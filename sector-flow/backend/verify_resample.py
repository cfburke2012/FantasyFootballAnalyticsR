"""Programmatic spot-check that weekly/monthly bars are true OHLCV aggregates
of the daily data (not sampled closes). Run:  python backend/verify_resample.py
"""
from __future__ import annotations

import sys

import numpy as np

from data import DataStore
import metrics as M


def verify(daily, tf: str, n_checks: int = 5) -> list[str]:
    bars = M.resample_ohlcv(daily, tf)
    rule = {"weekly": "W-FRI", "monthly": "ME"}[tf]
    groups = dict(list(daily.groupby(daily.index.to_period("W-FRI" if tf == "weekly" else "M"))))
    failures = []
    # Check evenly spaced bars across history, skipping the first (possibly partial) one.
    idx = np.linspace(1, len(bars) - 1, n_checks, dtype=int)
    for i in idx:
        ts = bars.index[i]
        period = ts.to_period("W-FRI" if tf == "weekly" else "M")
        g = groups.get(period)
        if g is None or g.empty:
            failures.append(f"{tf} {ts.date()}: no daily rows found")
            continue
        checks = {
            "open": (bars["open"].iloc[i], g["open"].iloc[0]),
            "high": (bars["high"].iloc[i], g["high"].max()),
            "low": (bars["low"].iloc[i], g["low"].min()),
            "close": (bars["close"].iloc[i], g["close"].iloc[-1]),
            "volume": (bars["volume"].iloc[i], g["volume"].sum()),
        }
        for field, (got, want) in checks.items():
            if not np.isclose(got, want, rtol=1e-9, equal_nan=True):
                failures.append(f"{tf} {ts.date()} {field}: bar={got} daily-agg={want}")
        # Also verify aggregated signed dollar flow = sum of daily signed flow.
        flow_bar = M.aggregate_flow(M.signed_dollar_flow_daily(daily), tf)
        want_flow = M.signed_dollar_flow_daily(g).sum()
        if not np.isclose(flow_bar.loc[ts], want_flow, rtol=1e-6):
            # Edge bars differ because daily diff() crosses the period boundary;
            # recompute boundary-aware flow for the comparison.
            prev_close = daily["close"].shift(1)
            sign = np.sign(daily["close"] - prev_close).fillna(0.0)
            tp = (daily["high"] + daily["low"] + daily["close"]) / 3.0
            want_flow = (sign * daily["volume"] * tp).loc[g.index].sum()
            if not np.isclose(flow_bar.loc[ts], want_flow, rtol=1e-6):
                failures.append(f"{tf} {ts.date()} flow: bar={flow_bar.loc[ts]} daily-agg={want_flow}")
    return failures


def main() -> int:
    store = DataStore()
    store.load()
    print(f"Data source: {store.source}; tickers: {len(store.daily)}")
    total_fail = 0
    for tk in ("XLK", "XLE", "SPY"):
        daily = store.daily[tk]
        for tf in ("weekly", "monthly"):
            fails = verify(daily, tf)
            status = "PASS" if not fails else "FAIL"
            print(f"  {tk} {tf:8s} resample check ({5} bars x 5 fields + flow): {status}")
            for f in fails:
                print(f"    !! {f}")
            total_fail += len(fails)
    print("RESAMPLE VERIFICATION:", "ALL PASS" if total_fail == 0 else f"{total_fail} FAILURES")
    return 1 if total_fail else 0


if __name__ == "__main__":
    sys.exit(main())
