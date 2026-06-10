"""Analytics layer: turns raw daily frames into ready-to-render API payloads.

Everything heavy happens here, once per refresh, so the browser only draws.
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

import metrics as M
from settings import BENCHMARK, SECTORS, TIMEFRAMES


def _clean(x):
    """JSON-safe float (NaN/inf -> None)."""
    if x is None or (isinstance(x, float) and not math.isfinite(x)):
        return None
    if isinstance(x, (np.floating, np.integer)):
        x = float(x)
        return x if math.isfinite(x) else None
    return x


def _series_tail(s: pd.Series, n: int) -> list[dict]:
    tail = s.tail(n)
    return [{"date": d.strftime("%Y-%m-%d"), "value": _clean(v)} for d, v in tail.items()]


class Analytics:
    def __init__(self, store, config: dict) -> None:
        self.store = store
        self.config = config
        self.payloads: dict[str, dict] = {}
        self.details: dict[tuple[str, str], dict] = {}

    # --------------------------------------------------------------- compute
    def recompute(self) -> None:
        cfg = self.config
        bench_daily = self.store.daily[BENCHMARK]
        for tf in TIMEFRAMES:
            n_bars = cfg["display_bars"][tf]
            z_win = cfg["zscore_window"][tf]
            obv_k = cfg["obv_roc_lookback"][tf]
            flow_k = cfg["flow_score_lookback"][tf]
            rrg_win = cfg["rrg_window"][tf]
            rrg_tail = cfg["rrg_tail"][tf]
            div_k = cfg["divergence"]["lookback"][tf]
            min_move = cfg["divergence"]["min_price_move_pct"] / 100.0

            bench = M.resample_ohlcv(bench_daily, tf)
            sectors_out, heat_rows, rrg_out, divergences = [], [], [], []

            for tk, name in SECTORS.items():
                daily = self.store.daily[tk]
                bars = M.resample_ohlcv(daily, tf)
                # Align benchmark to this sector's bars.
                bclose = bench["close"].reindex(bars.index).ffill()

                flow = M.aggregate_flow(M.signed_dollar_flow_daily(daily), tf)
                flow = flow.reindex(bars.index).fillna(0.0)
                dvol_avg = M.dollar_volume(bars).rolling(20, min_periods=5).mean()
                flow_norm = (flow / dvol_avg).clip(-3, 3)  # heatmap intensity

                cmf = M.cmf(bars, 20)
                obv = M.obv(bars)
                obv_roc = M.obv_roc(bars, obv_k)
                rel_vol = M.relative_volume(bars, 20)
                rs = M.rs_line(bars["close"], bclose)
                rs_mom_z = M.rs_momentum_z(bars["close"], bclose, flow_k, z_win)
                rrg = M.rrg_coords(bars["close"], bclose, rrg_win)

                # Component z-scores for the composite (each vs its own history).
                flow_sum_k = flow.rolling(flow_k, min_periods=1).sum()
                z_flow = M.rolling_z(flow_sum_k, z_win)
                z_cmf = M.rolling_z(cmf, z_win)
                z_obv = M.rolling_z(obv_roc, z_win)

                comp, parts = self._composite(z_flow, z_cmf, z_obv, rs_mom_z)

                div = self._divergence(tk, name, bars, cmf, obv_roc, flow, div_k, min_move)
                if div:
                    divergences.append(div)

                last = bars.index[-1]
                ret_1 = bars["close"].pct_change().iloc[-1]
                sectors_out.append({
                    "ticker": tk,
                    "name": name,
                    "close": _clean(bars["close"].iloc[-1]),
                    "change_pct": _clean(ret_1 * 100),
                    "composite": _clean(comp.iloc[-1]),
                    "components": {k: _clean(v.iloc[-1]) for k, v in parts.items()},
                    "flow_recent": _clean(flow_sum_k.iloc[-1]),
                    "cmf": _clean(cmf.iloc[-1]),
                    "obv_roc": _clean(obv_roc.iloc[-1]),
                    "rs_mom_z": _clean(rs_mom_z.iloc[-1]),
                    "rel_volume": _clean(rel_vol.iloc[-1]),
                    "divergence": div["kind"] if div else None,
                })
                heat_rows.append({
                    "ticker": tk,
                    "name": name,
                    "cells": _series_tail(flow_norm, n_bars),
                })
                tail = rrg.tail(rrg_tail)
                if not tail.empty:
                    rrg_out.append({
                        "ticker": tk,
                        "name": name,
                        "trail": [
                            {"date": d.strftime("%Y-%m-%d"),
                             "x": _clean(r.rs_ratio), "y": _clean(r.rs_momentum)}
                            for d, r in tail.iterrows()
                        ],
                    })

                self.details[(tk, tf)] = self._detail_payload(
                    tk, name, bars, bclose, flow, cmf, obv, obv_roc, rs, rel_vol,
                    comp, n_bars, tf,
                )

            order = sorted(
                sectors_out,
                key=lambda s: s["composite"] if s["composite"] is not None else -99,
                reverse=True,
            )
            for i, s in enumerate(order):
                s["rank"] = i + 1

            self.payloads[tf] = {
                "timeframe": tf,
                "dates": [c["date"] for c in heat_rows[0]["cells"]] if heat_rows else [],
                "heatmap": heat_rows,
                "leaderboard": order,
                "rrg": rrg_out,
                "divergences": divergences,
                "benchmark": {
                    "ticker": BENCHMARK,
                    "close": _clean(bench["close"].iloc[-1]),
                    "change_pct": _clean(bench["close"].pct_change().iloc[-1] * 100),
                },
            }

    # -------------------------------------------------------------- helpers
    def _composite(self, z_flow, z_cmf, z_obv, z_rs):
        w = dict(self.config["composite_weights"])
        total = sum(w.values())
        w = {k: v / total for k, v in w.items()}
        parts = {
            "dollar_flow": z_flow.clip(-3, 3),
            "cmf": z_cmf.clip(-3, 3),
            "obv_roc": z_obv.clip(-3, 3),
            "rs_momentum": z_rs.clip(-3, 3),
        }
        comp = sum(w[k] * parts[k].fillna(0.0) for k in parts)
        return comp, parts

    def _divergence(self, tk, name, bars, cmf, obv_roc, flow, k, min_move):
        """Price/flow divergence over the last k bars.

        Bearish: price up >= min_move while CMF deteriorated AND net flow or
        OBV-RoC is negative. Bullish is the mirror. Requires enough history.
        """
        if len(bars) < k + 2 or cmf.iloc[-1] is None:
            return None
        price_chg = bars["close"].iloc[-1] / bars["close"].iloc[-1 - k] - 1.0
        cmf_now, cmf_then = cmf.iloc[-1], cmf.iloc[-1 - k]
        if not (np.isfinite(price_chg) and np.isfinite(cmf_now) and np.isfinite(cmf_then)):
            return None
        flow_sum = flow.iloc[-k:].sum()
        obv_now = obv_roc.iloc[-1]
        obv_ok = np.isfinite(obv_now)

        base = {
            "ticker": tk, "name": name,
            "price_change_pct": _clean(price_chg * 100),
            "cmf_now": _clean(cmf_now), "cmf_then": _clean(cmf_then),
            "obv_roc": _clean(obv_now), "net_flow": _clean(flow_sum),
            "lookback_bars": k,
        }
        cmf_weaker = cmf_now < cmf_then and cmf_now < 0.05
        outflow = flow_sum < 0 or (obv_ok and obv_now < 0)
        if price_chg >= min_move and cmf_weaker and outflow:
            return {**base, "kind": "bearish",
                    "label": f"{tk}: price +{price_chg * 100:.1f}% but money flow deteriorating"}
        cmf_stronger = cmf_now > cmf_then and cmf_now > -0.05
        inflow = flow_sum > 0 or (obv_ok and obv_now > 0)
        if price_chg <= -min_move and cmf_stronger and inflow:
            return {**base, "kind": "bullish",
                    "label": f"{tk}: price {price_chg * 100:.1f}% but money flowing in"}
        return None

    def _detail_payload(self, tk, name, bars, bclose, flow, cmf, obv, obv_roc,
                        rs, rel_vol, comp, n_bars, tf):
        tail = bars.tail(n_bars)
        share_flow_series = None
        share_note = "Shares-outstanding history not available for this ticker via yfinance."
        s = self.store.shares.get(tk)
        if s is not None:
            sf = M.share_flow(s, bars["close"], tf)
            if sf is not None:
                share_flow_series = _series_tail(sf, n_bars)
                share_note = ("Approximate creation/redemption flow = change in shares "
                              "outstanding x price. Source: yfinance shares history "
                              "(coverage can lag or contain gaps).")
        rows = []
        for d in tail.index:
            rows.append({
                "date": d.strftime("%Y-%m-%d"),
                "open": _clean(bars.at[d, "open"]),
                "high": _clean(bars.at[d, "high"]),
                "low": _clean(bars.at[d, "low"]),
                "close": _clean(bars.at[d, "close"]),
                "volume": _clean(bars.at[d, "volume"]),
                "flow": _clean(flow.get(d)),
                "cmf": _clean(cmf.get(d)),
                "obv": _clean(obv.get(d)),
                "obv_roc": _clean(obv_roc.get(d)),
                "rs": _clean(rs.get(d)),
                "spy": _clean(bclose.get(d)),
                "rel_volume": _clean(rel_vol.get(d)),
                "composite": _clean(comp.get(d)),
            })
        return {
            "ticker": tk, "name": name, "timeframe": tf, "bars": rows,
            "share_flow": share_flow_series, "share_flow_note": share_note,
        }
