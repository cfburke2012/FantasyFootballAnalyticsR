"""Deterministic synthetic OHLCV generator.

Used only when Yahoo Finance is unreachable AND no cached data exists, so the
app remains fully demonstrable offline. The UI labels this mode prominently;
nothing here pretends to be real market data.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from settings import ALL_TICKERS, BENCHMARK, SECTORS

SEED = 42

# Per-sector market beta, annual drift, idiosyncratic vol (rough realism only).
_PROFILES = {
    "XLK":  (1.25, 0.16, 0.012),
    "XLF":  (1.10, 0.08, 0.010),
    "XLE":  (0.90, 0.05, 0.016),
    "XLV":  (0.75, 0.07, 0.008),
    "XLI":  (1.05, 0.09, 0.009),
    "XLP":  (0.60, 0.05, 0.007),
    "XLY":  (1.20, 0.10, 0.011),
    "XLU":  (0.55, 0.04, 0.009),
    "XLB":  (1.00, 0.06, 0.010),
    "XLRE": (0.85, 0.03, 0.011),
    "XLC":  (1.10, 0.09, 0.011),
    "SPY":  (1.00, 0.09, 0.000),
}
_BASE_PRICE = {
    "XLK": 180, "XLF": 42, "XLE": 88, "XLV": 140, "XLI": 120, "XLP": 78,
    "XLY": 175, "XLU": 70, "XLB": 85, "XLRE": 40, "XLC": 80, "SPY": 520,
}
_BASE_VOLUME = {
    "XLK": 6e6, "XLF": 35e6, "XLE": 16e6, "XLV": 9e6, "XLI": 9e6, "XLP": 10e6,
    "XLY": 5e6, "XLU": 12e6, "XLB": 6e6, "XLRE": 5e6, "XLC": 5e6, "SPY": 70e6,
}


def generate(years: int = 10, end: pd.Timestamp | None = None) -> dict[str, pd.DataFrame]:
    """Return {ticker: OHLCV DataFrame} on a business-day index."""
    rng = np.random.default_rng(SEED)
    end = end or pd.Timestamp.today().normalize()
    idx = pd.bdate_range(end=end, periods=int(years * 252))
    n = len(idx)

    market = rng.normal(0.0003, 0.009, n)
    # Volatility clustering: a couple of stress windows.
    for s in (int(n * 0.35), int(n * 0.7)):
        market[s:s + 40] += rng.normal(-0.004, 0.018, 40)

    # Slow sector rotation regimes so the RRG view has structure.
    t = np.arange(n)
    rotation = {tk: 0.0006 * np.sin(2 * np.pi * (t / 500 + i / len(SECTORS)))
                for i, tk in enumerate(SECTORS)}

    out: dict[str, pd.DataFrame] = {}
    for tk in ALL_TICKERS:
        beta, drift, ivol = _PROFILES[tk]
        rets = drift / 252 + beta * market + rng.normal(0, ivol, n)
        if tk != BENCHMARK:
            rets = rets + rotation[tk]
        close = _BASE_PRICE[tk] * np.exp(np.cumsum(rets))

        # Volume: lognormal with autocorrelation, amplified by |return|.
        lv = np.log(_BASE_VOLUME[tk]) + np.cumsum(rng.normal(0, 0.03, n)) * 0.1
        vol = np.exp(lv) * (1 + 25 * np.abs(rets)) * np.exp(rng.normal(0, 0.25, n))

        out[tk] = _ohlcv_from_close(idx, close, vol, rng)

    _inject_divergences(out, rng)
    return out


def _ohlcv_from_close(idx, close, volume, rng) -> pd.DataFrame:
    n = len(close)
    prev = np.concatenate([[close[0]], close[:-1]])
    opn = prev * np.exp(rng.normal(0, 0.002, n))
    span = np.abs(rng.normal(0, 0.006, n)) + 0.002
    hi = np.maximum(opn, close) * (1 + span * rng.uniform(0.2, 1.0, n))
    lo = np.minimum(opn, close) * (1 - span * rng.uniform(0.2, 1.0, n))
    return pd.DataFrame(
        {"open": opn, "high": hi, "low": lo, "close": close,
         "volume": volume.astype(np.int64)},
        index=idx,
    )


def _distribution_pattern(rng, k: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Returns (returns, volume multipliers, close position in bar range) for a
    'price up but money flowing out' tape: small low-volume up days punctuated
    by heavy high-volume down days, with weak closes."""
    rets, volm, cpos = [], [], []
    while len(rets) < k:
        rets += [rng.uniform(0.003, 0.006), rng.uniform(0.003, 0.006),
                 -rng.uniform(0.003, 0.005)]
        volm += [rng.uniform(0.4, 0.7), rng.uniform(0.4, 0.7),
                 rng.uniform(2.2, 3.2)]
        cpos += [rng.uniform(0.35, 0.55), rng.uniform(0.35, 0.55),
                 rng.uniform(0.02, 0.15)]
    return (np.array(rets[:k]), np.array(volm[:k]), np.array(cpos[:k]))


def _apply_pattern(df: pd.DataFrame, rets, volm, cpos, rng) -> None:
    """Overwrite the last len(rets) bars of df with the given daily pattern."""
    k = len(rets)
    base = df["close"].iloc[-k - 1]
    close = base * np.cumprod(1 + rets)
    span = close * rng.uniform(0.008, 0.016, k)          # daily bar range
    low = close - cpos * span
    high = low + span
    opn = np.clip(close * (1 + rng.normal(0, 0.002, k)), low, high)
    vol = (df["volume"].iloc[-k - 60:-k].mean() * volm).astype(np.int64)
    df.iloc[-k:, df.columns.get_indexer(["open", "high", "low", "close", "volume"])] = \
        np.column_stack([opn, high, low, close, vol])


def _inject_divergences(data: dict[str, pd.DataFrame], rng) -> None:
    """Shape the last ~30 sessions of two sectors so divergence detection has
    legitimate cases to find:

    XLU — bearish divergence: net price rise driven by small low-volume up
    days, with heavy-volume down days and weak closes (CMF/OBV deteriorate).
    XLB — bullish divergence: the mirror image (price drifts down, but heavy
    volume arrives on up days with strong closes).
    """
    k = 30
    rets, volm, cpos = _distribution_pattern(rng, k)
    _apply_pattern(data["XLU"], rets, volm, cpos, rng)

    rets, volm, cpos = _distribution_pattern(rng, k)
    _apply_pattern(data["XLB"], -rets, volm, 1.0 - cpos, rng)
