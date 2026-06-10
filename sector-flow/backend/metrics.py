"""Metrics layer: pure functions on OHLCV DataFrames.

Every function takes/returns pandas objects and has no I/O, so each is
individually testable. Daily frames are the source of truth; weekly/monthly
bars are proper OHLCV aggregations (open=first, high=max, low=min,
close=last, volume=sum), never sampled closes.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

_RULES = {"daily": None, "weekly": "W-FRI", "monthly": "ME"}

_AGG = {"open": "first", "high": "max", "low": "min", "close": "last", "volume": "sum"}


def resample_ohlcv(daily: pd.DataFrame, timeframe: str) -> pd.DataFrame:
    """Aggregate a daily OHLCV frame to the requested timeframe."""
    rule = _RULES[timeframe]
    if rule is None:
        return daily
    out = daily.resample(rule).agg(_AGG).dropna(subset=["close"])
    # Drop a trailing bin that contains zero source rows (can appear around
    # holidays at the edge of the index).
    return out[out["volume"].notna()]


def typical_price(df: pd.DataFrame) -> pd.Series:
    return (df["high"] + df["low"] + df["close"]) / 3.0


def signed_dollar_flow_daily(daily: pd.DataFrame) -> pd.Series:
    """Signed dollar volume: sign of close-to-close change x (volume x typical
    price). The typical price (H+L+C)/3 stands in for VWAP, which Yahoo does
    not provide."""
    sign = np.sign(daily["close"].diff()).fillna(0.0)
    return sign * daily["volume"] * typical_price(daily)


def aggregate_flow(daily_flow: pd.Series, timeframe: str) -> pd.Series:
    """Daily signed flow summed into weekly/monthly buckets."""
    rule = _RULES[timeframe]
    if rule is None:
        return daily_flow
    return daily_flow.resample(rule).sum()


def dollar_volume(df: pd.DataFrame) -> pd.Series:
    return df["volume"] * typical_price(df)


def cmf(df: pd.DataFrame, n: int = 20) -> pd.Series:
    """Chaikin Money Flow over n bars of the given timeframe."""
    span = (df["high"] - df["low"]).replace(0, np.nan)
    mfm = ((df["close"] - df["low"]) - (df["high"] - df["close"])) / span
    mfv = (mfm * df["volume"]).fillna(0.0)
    vol_sum = df["volume"].rolling(n, min_periods=n // 2).sum()
    return mfv.rolling(n, min_periods=n // 2).sum() / vol_sum.replace(0, np.nan)


def obv(df: pd.DataFrame) -> pd.Series:
    sign = np.sign(df["close"].diff()).fillna(0.0)
    return (sign * df["volume"]).cumsum()


def obv_roc(df: pd.DataFrame, k: int, vol_window: int = 20) -> pd.Series:
    """OBV rate of change, normalized: net shares accumulated over the last k
    bars expressed in units of average bar volume. >0 means net accumulation,
    and rising values mean accumulation is accelerating."""
    o = obv(df)
    avg_vol = df["volume"].rolling(vol_window, min_periods=5).mean()
    return (o - o.shift(k)) / (avg_vol * k).replace(0, np.nan)


def relative_volume(df: pd.DataFrame, n: int = 20) -> pd.Series:
    return df["volume"] / df["volume"].rolling(n, min_periods=5).mean().replace(0, np.nan)


def rs_line(close: pd.Series, bench_close: pd.Series) -> pd.Series:
    """Relative strength ratio vs benchmark, scaled to 100 at series start."""
    ratio = (close / bench_close).dropna()
    return 100.0 * ratio / ratio.iloc[0]


def rolling_z(s: pd.Series, window: int) -> pd.Series:
    mean = s.rolling(window, min_periods=max(8, window // 4)).mean()
    std = s.rolling(window, min_periods=max(8, window // 4)).std()
    return (s - mean) / std.replace(0, np.nan)


def rs_momentum_z(close: pd.Series, bench_close: pd.Series, k: int, z_window: int) -> pd.Series:
    """The rotation signal: z-score of the RS ratio's k-bar rate of change."""
    ratio = close / bench_close
    roc = ratio.pct_change(k)
    return rolling_z(roc, z_window)


def rrg_coords(close: pd.Series, bench_close: pd.Series, window: int) -> pd.DataFrame:
    """JdK-style RS-Ratio / RS-Momentum approximation, both centered at 100.

    rs_ratio    = 100 + z(RS vs its own rolling window)
    rs_momentum = 100 + z(rate of change of rs_ratio)
    """
    rs = 100.0 * close / bench_close
    rs_ratio = 100.0 + rolling_z(rs, window)
    mom = rs_ratio.diff(1).rolling(3, min_periods=1).mean()
    rs_mom = 100.0 + rolling_z(mom, window)
    return pd.DataFrame({"rs_ratio": rs_ratio, "rs_momentum": rs_mom}).dropna()


def share_flow(shares: pd.Series, close: pd.Series, timeframe: str) -> pd.Series | None:
    """Creation/redemption $ flow: change in shares outstanding x price.
    Returns None when shares history is too sparse to be meaningful."""
    if shares is None or len(shares) < 10:
        return None
    aligned = shares.reindex(close.index).ffill()
    if aligned.notna().sum() < 10:
        return None
    flow = aligned.diff() * close
    rule = _RULES[timeframe]
    if rule is not None:
        flow = flow.resample(rule).sum()
    return flow
