"""Holdings layer: ETF constituent lists + per-holding performance.

Sources, in order:
1. SSGA daily holdings XLSX (free, no key, full constituent list with weights)
2. yfinance funds_data top holdings (top 10 only)
3. A static demo snapshot (sample mode / fully offline), clearly labeled

Per-holding returns (1D / 1W / 1M / YTD / 1Y) are computed from a batch
yfinance download of daily closes. Payloads are cached in SQLite with a TTL.
"""
from __future__ import annotations

import json
import logging
import time

import numpy as np
import pandas as pd

from settings import BENCHMARK, SECTORS
from data import _connect

log = logging.getLogger("sectorflow.holdings")

TTL_SECONDS = 12 * 3600

SSGA_URL = ("https://www.ssga.com/us/en/intermediary/library-content/"
            "products/fund-data/etfs/us/holdings-daily-us-en-{t}.xlsx")

# Static fallback so the holdings page still demonstrates offline. Top-10
# names per sector as of early 2025 — labeled as a demo snapshot in the UI,
# never presented as live composition.
DEMO_HOLDINGS = {
    "XLK": ["MSFT", "AAPL", "NVDA", "AVGO", "ORCL", "CRM", "AMD", "ADBE", "CSCO", "ACN"],
    "XLF": ["BRK-B", "JPM", "V", "MA", "BAC", "WFC", "GS", "SPGI", "AXP", "MS"],
    "XLE": ["XOM", "CVX", "COP", "WMB", "EOG", "OKE", "SLB", "PSX", "MPC", "KMI"],
    "XLV": ["LLY", "UNH", "JNJ", "ABBV", "MRK", "TMO", "ABT", "ISRG", "AMGN", "DHR"],
    "XLI": ["GE", "CAT", "RTX", "UBER", "HON", "UNP", "ETN", "ADP", "DE", "LMT"],
    "XLP": ["PG", "COST", "WMT", "KO", "PEP", "PM", "MDLZ", "MO", "CL", "TGT"],
    "XLY": ["AMZN", "TSLA", "HD", "MCD", "BKNG", "LOW", "TJX", "SBUX", "NKE", "CMG"],
    "XLU": ["NEE", "SO", "DUK", "CEG", "SRE", "AEP", "VST", "D", "PCG", "EXC"],
    "XLB": ["LIN", "SHW", "APD", "ECL", "FCX", "NEM", "CTVA", "DD", "MLM", "VMC"],
    "XLRE": ["PLD", "AMT", "EQIX", "WELL", "SPG", "DLR", "PSA", "O", "CCI", "CBRE"],
    "XLC": ["META", "GOOGL", "GOOG", "NFLX", "TMUS", "DIS", "CMCSA", "T", "VZ", "EA"],
}

# Trading-day offsets for each return horizon (YTD handled separately).
HORIZONS = {"r1d": 1, "r1w": 5, "r1m": 21, "r1y": 252}


def get_holdings_payload(etf: str, source_mode: str, force: bool = False) -> dict:
    """Main entry: cached {etf, holdings:[...], source, as_of, note} payload."""
    etf = etf.upper()
    if etf not in SECTORS:
        raise KeyError(etf)
    if not force:
        cached = _read_cached(etf)
        if cached is not None:
            return cached

    if source_mode == "sample":
        payload = _demo_payload(etf)
    else:
        holdings, src = _fetch_constituents(etf)
        if holdings is None:
            payload = _demo_payload(
                etf,
                note_prefix="Live holdings sources unreachable — showing a static "
                            "demo snapshot with synthetic returns. ",
            )
        else:
            payload = _live_payload(etf, holdings, src)

    _write_cached(etf, payload)
    return payload


# ----------------------------------------------------------- constituents
def _fetch_constituents(etf: str):
    """Returns ([{symbol, name, weight}], source_label) or (None, None)."""
    try:
        rows = _fetch_ssga(etf)
        if rows:
            return rows, "SSGA daily holdings file (full constituent list)"
    except Exception as exc:
        log.warning("SSGA holdings fetch failed for %s: %s", etf, exc)
    try:
        rows = _fetch_yf_top(etf)
        if rows:
            return rows, "Yahoo Finance top holdings (top 10 only — SSGA file unreachable)"
    except Exception as exc:
        log.warning("yfinance top-holdings fetch failed for %s: %s", etf, exc)
    return None, None


def _fetch_ssga(etf: str) -> list[dict] | None:
    import io
    import requests

    r = requests.get(SSGA_URL.format(t=etf.lower()), timeout=30,
                     headers={"User-Agent": "Mozilla/5.0"})
    r.raise_for_status()
    raw = pd.read_excel(io.BytesIO(r.content), header=None, engine="openpyxl")
    # Locate the header row (contains both 'Ticker' and 'Weight').
    hdr = None
    for i in range(min(10, len(raw))):
        vals = [str(v).strip().lower() for v in raw.iloc[i].tolist()]
        if "ticker" in vals and any("weight" in v for v in vals):
            hdr = i
            break
    if hdr is None:
        return None
    df = raw.iloc[hdr + 1:].copy()
    df.columns = [str(v).strip().lower() for v in raw.iloc[hdr].tolist()]
    wcol = next(c for c in df.columns if "weight" in c)
    ncol = "name" if "name" in df.columns else df.columns[0]
    out = []
    for _, row in df.iterrows():
        sym = str(row.get("ticker", "")).strip()
        if not sym or sym.lower() in ("nan", "-", "cash_usd", "usd"):
            continue
        try:
            w = float(row[wcol])
        except (TypeError, ValueError):
            continue
        if not np.isfinite(w) or w <= 0:
            continue
        out.append({"symbol": sym.replace(".", "-"), "name": str(row.get(ncol, sym)).strip(),
                    "weight": w})
    out.sort(key=lambda x: -x["weight"])
    return out or None


def _fetch_yf_top(etf: str) -> list[dict] | None:
    import yfinance as yf

    th = yf.Ticker(etf).funds_data.top_holdings
    if th is None or th.empty:
        return None
    out = []
    for sym, row in th.iterrows():
        out.append({
            "symbol": str(sym).replace(".", "-"),
            "name": str(row.get("Name", sym)),
            "weight": float(row.get("Holding Percent", 0)) * 100.0,
        })
    return out or None


# ------------------------------------------------------------ performance
def _compute_returns(closes: pd.DataFrame) -> dict[str, dict]:
    """closes: DataFrame of daily adjusted closes, columns = symbols."""
    out: dict[str, dict] = {}
    if closes.empty:
        return out
    year_start = pd.Timestamp(closes.index[-1].year, 1, 1)
    for sym in closes.columns:
        s = closes[sym].dropna()
        if len(s) < 2:
            continue
        last = s.iloc[-1]
        rets = {}
        for key, k in HORIZONS.items():
            rets[key] = (last / s.iloc[-1 - k] - 1) * 100 if len(s) > k else None
        prior = s[s.index < year_start]
        rets["ytd"] = (last / prior.iloc[-1] - 1) * 100 if len(prior) else None
        rets["last"] = float(last)
        out[sym] = {k: (None if v is None or not np.isfinite(v) else float(v))
                    for k, v in rets.items()}
    return out


def _live_payload(etf: str, holdings: list[dict], src: str) -> dict:
    import yfinance as yf

    symbols = [h["symbol"] for h in holdings] + [etf, BENCHMARK]
    closes = pd.DataFrame()
    note = ""
    try:
        raw = yf.download(symbols, period="2y", interval="1d", auto_adjust=True,
                          progress=False)["Close"]
        closes = raw.to_frame() if isinstance(raw, pd.Series) else raw
    except Exception as exc:
        log.warning("Holdings price fetch failed for %s: %s", etf, exc)
        note = ("Price history fetch failed — weights shown, returns unavailable. "
                "Hit refresh to retry. ")
    perf = _compute_returns(closes)
    return _assemble(etf, holdings, perf, source=src, note=note, mode="live")


def _demo_payload(etf: str, note_prefix: str = "") -> dict:
    rng = np.random.default_rng(abs(hash(etf)) % (2**32))
    holdings, perf = [], {}
    syms = DEMO_HOLDINGS[etf]
    weights = np.sort(rng.uniform(2, 14, len(syms)))[::-1]
    weights = weights / weights.sum() * 75.0  # top-10 ≈ 75% of fund
    for sym, w in zip(syms, weights):
        holdings.append({"symbol": sym, "name": sym, "weight": float(w)})
        base = rng.normal(0, 1)
        perf[sym] = {
            "r1d": float(rng.normal(0.1 * base, 0.8)),
            "r1w": float(rng.normal(0.4 * base, 1.8)),
            "r1m": float(rng.normal(1.2 * base, 4.0)),
            "ytd": float(rng.normal(3.0 * base, 9.0)),
            "r1y": float(rng.normal(6.0 * base, 16.0)),
            "last": float(rng.uniform(40, 600)),
        }
    for bench in (etf, BENCHMARK):
        perf[bench] = {
            "r1d": float(rng.normal(0, 0.5)), "r1w": float(rng.normal(0, 1.2)),
            "r1m": float(rng.normal(0.8, 2.5)), "ytd": float(rng.normal(2.5, 6.0)),
            "r1y": float(rng.normal(7.0, 10.0)), "last": float(rng.uniform(40, 600)),
        }
    return _assemble(
        etf, holdings, perf,
        source="Static demo snapshot (offline mode) — composition approximate, returns synthetic",
        note=note_prefix + "This is NOT live data.",
        mode="demo",
    )


def _assemble(etf, holdings, perf, source, note, mode) -> dict:
    rows = []
    for h in holdings:
        p = perf.get(h["symbol"], {})
        rows.append({**h,
                     "last": p.get("last"),
                     "r1d": p.get("r1d"), "r1w": p.get("r1w"), "r1m": p.get("r1m"),
                     "ytd": p.get("ytd"), "r1y": p.get("r1y")})
    benchmarks = []
    for tk, label in ((etf, f"{etf} (this ETF)"), (BENCHMARK, "SPY (benchmark)")):
        p = perf.get(tk, {})
        benchmarks.append({"symbol": tk, "name": label, "weight": None,
                           "last": p.get("last"),
                           "r1d": p.get("r1d"), "r1w": p.get("r1w"), "r1m": p.get("r1m"),
                           "ytd": p.get("ytd"), "r1y": p.get("r1y")})
    return {
        "etf": etf,
        "etf_name": SECTORS[etf],
        "mode": mode,
        "source": source,
        "note": note,
        "as_of": pd.Timestamp.today().strftime("%Y-%m-%d"),
        "fetched_at": time.time(),
        "benchmarks": benchmarks,
        "holdings": rows,
    }


# ------------------------------------------------------------------ cache
def _read_cached(etf: str) -> dict | None:
    try:
        con = _connect()
        con.execute("""CREATE TABLE IF NOT EXISTS holdings_cache (
            etf TEXT PRIMARY KEY, payload TEXT, fetched_at REAL)""")
        row = con.execute("SELECT payload, fetched_at FROM holdings_cache WHERE etf=?",
                          (etf,)).fetchone()
        con.close()
        if row and (time.time() - row[1]) < TTL_SECONDS:
            return json.loads(row[0])
    except Exception as exc:
        log.warning("Holdings cache read failed: %s", exc)
    return None


def _write_cached(etf: str, payload: dict) -> None:
    try:
        con = _connect()
        con.execute("""CREATE TABLE IF NOT EXISTS holdings_cache (
            etf TEXT PRIMARY KEY, payload TEXT, fetched_at REAL)""")
        con.execute(
            "INSERT INTO holdings_cache (etf, payload, fetched_at) VALUES (?,?,?) "
            "ON CONFLICT(etf) DO UPDATE SET payload=excluded.payload, "
            "fetched_at=excluded.fetched_at",
            (etf, json.dumps(payload), time.time()),
        )
        con.commit()
        con.close()
    except Exception as exc:
        log.warning("Holdings cache write failed: %s", exc)
