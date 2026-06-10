"""Unit tests for the metrics layer. Run: pytest backend/tests -q"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import metrics as M  # noqa: E402


@pytest.fixture
def daily():
    idx = pd.bdate_range("2024-01-01", periods=300)
    rng = np.random.default_rng(7)
    close = 100 * np.exp(np.cumsum(rng.normal(0.0003, 0.01, 300)))
    high = close * (1 + np.abs(rng.normal(0, 0.005, 300)))
    low = close * (1 - np.abs(rng.normal(0, 0.005, 300)))
    opn = (high + low) / 2
    vol = rng.integers(1_000_000, 5_000_000, 300)
    return pd.DataFrame(
        {"open": opn, "high": high, "low": low, "close": close, "volume": vol},
        index=idx,
    )


def test_weekly_resample_is_true_aggregate(daily):
    weekly = M.resample_ohlcv(daily, "weekly")
    period = weekly.index[5].to_period("W-FRI")
    g = daily[daily.index.to_period("W-FRI") == period]
    assert weekly["open"].iloc[5] == g["open"].iloc[0]
    assert weekly["high"].iloc[5] == g["high"].max()
    assert weekly["low"].iloc[5] == g["low"].min()
    assert weekly["close"].iloc[5] == g["close"].iloc[-1]
    assert weekly["volume"].iloc[5] == g["volume"].sum()


def test_monthly_volume_sums(daily):
    monthly = M.resample_ohlcv(daily, "monthly")
    assert monthly["volume"].sum() == daily["volume"].sum()


def test_signed_flow_sign_follows_price(daily):
    flow = M.signed_dollar_flow_daily(daily)
    up = daily["close"].diff() > 0
    assert (flow[up.fillna(False)] > 0).all()
    assert (flow[(~up).fillna(False) & daily["close"].diff().notna() & (daily["close"].diff() < 0)] < 0).all()


def test_cmf_bounded(daily):
    c = M.cmf(daily, 20).dropna()
    assert ((c >= -1) & (c <= 1)).all()


def test_cmf_sign_for_strong_closes():
    idx = pd.bdate_range("2024-01-01", periods=40)
    close = np.linspace(100, 110, 40)
    df = pd.DataFrame({
        "open": close - 0.5, "high": close + 0.1, "low": close - 2.0,
        "close": close, "volume": np.full(40, 1e6),
    }, index=idx)  # closes pinned near the high -> CMF strongly positive
    assert M.cmf(df, 20).iloc[-1] > 0.5


def test_obv_monotone_when_price_rises(daily):
    df = daily.copy()
    df["close"] = np.linspace(100, 120, len(df))
    o = M.obv(df)
    assert (o.diff().dropna() >= 0).all()


def test_rolling_z_centered():
    s = pd.Series(np.random.default_rng(1).normal(0, 1, 500))
    z = M.rolling_z(s, 100).dropna()
    assert abs(z.mean()) < 0.2


def test_rrg_coords_centered(daily):
    bench = daily["close"] * (1 + np.random.default_rng(2).normal(0, 0.001, len(daily)))
    rrg = M.rrg_coords(daily["close"], bench, 20)
    assert {"rs_ratio", "rs_momentum"} <= set(rrg.columns)
    assert (rrg["rs_ratio"] - 100).abs().mean() < 5


def test_share_flow_none_when_sparse(daily):
    assert M.share_flow(pd.Series(dtype=float), daily["close"], "weekly") is None


def test_share_flow_aggregates(daily):
    shares = pd.Series(1e9, index=daily.index)
    shares.iloc[150:] = 1.01e9  # one creation event
    sf = M.share_flow(shares, daily["close"], "daily")
    expected = 0.01e9 * daily["close"].iloc[150]
    assert np.isclose(sf.iloc[150], expected)
    assert np.isclose(sf.dropna().sum(), expected)
