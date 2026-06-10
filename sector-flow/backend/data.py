"""Data layer: Yahoo Finance fetch + SQLite cache + offline fallback.

Resolution order:
1. Fresh cache (younger than cache_max_age_hours)  -> source "cache"
2. Yahoo Finance via yfinance                      -> source "live"
3. Stale cache (Yahoo unreachable)                 -> source "stale-cache"
4. Deterministic synthetic data                    -> source "sample"

The chosen source and fetch timestamp are surfaced through get_meta() so the
UI can show data age and warn when it is not looking at live data.
"""
from __future__ import annotations

import json
import logging
import sqlite3
import time
from datetime import datetime, timezone

import pandas as pd

import sample_data
from settings import ALL_TICKERS, CACHE_DIR, DB_PATH, load_config

log = logging.getLogger("sectorflow.data")

_COLS = ["open", "high", "low", "close", "volume"]


def _connect() -> sqlite3.Connection:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.execute(
        """CREATE TABLE IF NOT EXISTS prices (
            ticker TEXT, date TEXT, open REAL, high REAL, low REAL,
            close REAL, volume INTEGER, PRIMARY KEY (ticker, date))"""
    )
    con.execute(
        """CREATE TABLE IF NOT EXISTS shares (
            ticker TEXT, date TEXT, shares REAL, PRIMARY KEY (ticker, date))"""
    )
    con.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)")
    return con


class DataStore:
    """Owns the price/shares cache and the in-memory daily frames."""

    def __init__(self) -> None:
        self.config = load_config()
        self.daily: dict[str, pd.DataFrame] = {}
        self.shares: dict[str, pd.Series] = {}
        self.source: str = "none"
        self.fetched_at: float | None = None
        self.fetch_errors: list[str] = []

    # ------------------------------------------------------------------ load
    def load(self, force_refresh: bool = False) -> None:
        self.fetch_errors = []
        cached, cached_at, cached_source = self._read_cache()
        max_age = self.config.get("cache_max_age_hours", 12) * 3600
        cache_fresh = (
            cached
            and cached_at is not None
            and (time.time() - cached_at) < max_age
        )

        if cache_fresh and not force_refresh:
            self.daily = cached
            self.fetched_at = cached_at
            self.source = "sample" if cached_source == "sample" else "cache"
            self.shares = self._read_shares_cache()
            log.info("Loaded %d tickers from fresh cache", len(cached))
            return

        live = self._fetch_yahoo()
        if live:
            self.daily = live
            self.fetched_at = time.time()
            self.source = "live"
            self._write_cache(live, source="live")
            self._fetch_shares()
            return

        if cached:
            self.daily = cached
            self.fetched_at = cached_at
            self.source = "sample" if cached_source == "sample" else "stale-cache"
            self.shares = self._read_shares_cache()
            log.warning("Yahoo unreachable; serving stale cache")
            return

        log.warning("Yahoo unreachable and no cache; generating sample data")
        self.daily = sample_data.generate(self.config.get("history_years", 10))
        self.fetched_at = time.time()
        self.source = "sample"
        self._write_cache(self.daily, source="sample")

    # ----------------------------------------------------------------- yahoo
    def _fetch_yahoo(self) -> dict[str, pd.DataFrame] | None:
        try:
            import yfinance as yf

            years = self.config.get("history_years", 10)
            raw = yf.download(
                ALL_TICKERS,
                period=f"{years}y",
                interval="1d",
                auto_adjust=False,
                progress=False,
                group_by="ticker",
                threads=True,
            )
            if raw is None or raw.empty:
                self.fetch_errors.append("yfinance returned no data")
                return None
            out: dict[str, pd.DataFrame] = {}
            for tk in ALL_TICKERS:
                try:
                    df = raw[tk][["Open", "High", "Low", "Close", "Volume"]].copy()
                except KeyError:
                    self.fetch_errors.append(f"{tk}: missing from response")
                    continue
                df.columns = _COLS
                df = df.dropna(subset=["close"])
                # Holidays / halts can leave zero-volume rows; keep them but
                # guard against fully empty frames.
                if len(df) < 100:
                    self.fetch_errors.append(f"{tk}: only {len(df)} rows")
                    continue
                df.index = pd.to_datetime(df.index).tz_localize(None)
                out[tk] = df.sort_index()
            if len(out) != len(ALL_TICKERS):
                missing = set(ALL_TICKERS) - set(out)
                self.fetch_errors.append(f"incomplete fetch, missing {sorted(missing)}")
                return None
            return out
        except Exception as exc:  # network blocked, rate limit, schema change
            self.fetch_errors.append(f"yfinance error: {exc}")
            log.warning("Yahoo fetch failed: %s", exc)
            return None

    def _fetch_shares(self) -> None:
        """Best-effort shares-outstanding history for creation/redemption flows.
        yfinance coverage here is spotty; failure is expected and non-fatal."""
        self.shares = {}
        try:
            import yfinance as yf

            start = (pd.Timestamp.today() - pd.DateOffset(years=2)).strftime("%Y-%m-%d")
            for tk in ALL_TICKERS:
                try:
                    s = yf.Ticker(tk).get_shares_full(start=start)
                    if s is None or len(s) < 10:
                        continue
                    s.index = pd.to_datetime(s.index).tz_localize(None).normalize()
                    self.shares[tk] = s.groupby(s.index).last().astype(float)
                except Exception:
                    continue
            self._write_shares_cache()
            log.info("Shares-outstanding history available for %d tickers", len(self.shares))
        except Exception as exc:
            log.warning("Shares fetch failed entirely: %s", exc)

    # ----------------------------------------------------------------- cache
    def _read_cache(self):
        if not DB_PATH.exists():
            return {}, None, None
        try:
            con = _connect()
            df = pd.read_sql("SELECT * FROM prices", con, parse_dates=["date"])
            row = con.execute("SELECT value FROM meta WHERE key='fetch_info'").fetchone()
            con.close()
            if df.empty or row is None:
                return {}, None, None
            info = json.loads(row[0])
            out = {}
            for tk, grp in df.groupby("ticker"):
                out[tk] = grp.set_index("date")[_COLS].sort_index()
            if set(ALL_TICKERS) - set(out):
                return {}, None, None
            return out, info.get("fetched_at"), info.get("source")
        except Exception as exc:
            log.warning("Cache read failed: %s", exc)
            return {}, None, None

    def _write_cache(self, data: dict[str, pd.DataFrame], source: str) -> None:
        try:
            con = _connect()
            con.execute("DELETE FROM prices")
            for tk, df in data.items():
                rows = df.reset_index()
                rows.columns = ["date"] + _COLS
                rows.insert(0, "ticker", tk)
                rows["date"] = rows["date"].dt.strftime("%Y-%m-%d")
                rows.to_sql("prices", con, if_exists="append", index=False)
            info = json.dumps({"fetched_at": self.fetched_at, "source": source})
            con.execute(
                "INSERT INTO meta (key, value) VALUES ('fetch_info', ?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (info,),
            )
            con.commit()
            con.close()
        except Exception as exc:
            log.warning("Cache write failed: %s", exc)

    def _write_shares_cache(self) -> None:
        try:
            con = _connect()
            con.execute("DELETE FROM shares")
            for tk, s in self.shares.items():
                rows = s.reset_index()
                rows.columns = ["date", "shares"]
                rows.insert(0, "ticker", tk)
                rows["date"] = rows["date"].dt.strftime("%Y-%m-%d")
                rows.to_sql("shares", con, if_exists="append", index=False)
            con.commit()
            con.close()
        except Exception as exc:
            log.warning("Shares cache write failed: %s", exc)

    def _read_shares_cache(self) -> dict[str, pd.Series]:
        try:
            con = _connect()
            df = pd.read_sql("SELECT * FROM shares", con, parse_dates=["date"])
            con.close()
            return {tk: grp.set_index("date")["shares"].sort_index()
                    for tk, grp in df.groupby("ticker")}
        except Exception:
            return {}

    # ------------------------------------------------------------------ meta
    def get_meta(self) -> dict:
        age_min = None
        as_of = None
        if self.fetched_at:
            age_min = round((time.time() - self.fetched_at) / 60, 1)
        if self.daily:
            as_of = max(df.index.max() for df in self.daily.values()).strftime("%Y-%m-%d")
        return {
            "source": self.source,
            "fetched_at": datetime.fromtimestamp(self.fetched_at, tz=timezone.utc).isoformat()
            if self.fetched_at else None,
            "age_minutes": age_min,
            "data_as_of": as_of,
            "tickers": len(self.daily),
            "share_flows_available": sorted(self.shares.keys()),
            "fetch_errors": self.fetch_errors,
        }
