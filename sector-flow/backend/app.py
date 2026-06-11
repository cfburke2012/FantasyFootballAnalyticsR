"""API layer: FastAPI app serving precomputed analytics + the built frontend.

Run from the sector-flow directory:  ./run.sh   (or: uvicorn app:app --app-dir backend)
"""
from __future__ import annotations

import logging
import threading

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from analytics import Analytics
from data import DataStore
from settings import ROOT, SECTORS, TIMEFRAMES, load_config

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("sectorflow.app")

app = FastAPI(title="Sector Money Flow Tracker")

_store = DataStore()
_analytics = Analytics(_store, _store.config)
_lock = threading.Lock()


@app.on_event("startup")
def _startup() -> None:
    _refresh(force=False)


def _refresh(force: bool) -> None:
    with _lock:
        _store.load(force_refresh=force)
        _analytics.config = load_config()  # pick up weight edits on refresh
        _store.config = _analytics.config
        _analytics.recompute()
    log.info("Analytics ready (source=%s)", _store.source)


@app.get("/api/meta")
def meta():
    cfg = _analytics.config
    return {
        "data": _store.get_meta(),
        "sectors": SECTORS,
        "timeframes": list(TIMEFRAMES),
        "auto_refresh_minutes": cfg.get("auto_refresh_minutes", 0),
        "composite": {
            "weights": cfg["composite_weights"],
            "formula": (
                "Composite = Σ wᵢ · zᵢ, weights normalized to sum to 1. "
                "Components (each a rolling z-score of the sector vs its own history, "
                "clipped to ±3): "
                "(1) dollar_flow — net signed dollar volume (sign of daily close change × "
                "volume × typical price (H+L+C)/3) summed over the scoring lookback; "
                "(2) cmf — 20-period Chaikin Money Flow; "
                "(3) obv_roc — On-Balance Volume change over the lookback, in units of "
                "average bar volume; "
                "(4) rs_momentum — z-score of the rate of change of the price ratio vs SPY "
                "(the rotation signal). "
                "Weights and all lookbacks are configurable in sector-flow/config.yaml."
            ),
            "zscore_window": cfg["zscore_window"],
            "flow_score_lookback": cfg["flow_score_lookback"],
            "obv_roc_lookback": cfg["obv_roc_lookback"],
        },
    }


@app.get("/api/dashboard/{timeframe}")
def dashboard(timeframe: str):
    if timeframe not in TIMEFRAMES:
        raise HTTPException(404, f"unknown timeframe '{timeframe}'")
    payload = _analytics.payloads.get(timeframe)
    if payload is None:
        raise HTTPException(503, "analytics not ready")
    return payload


@app.get("/api/sector/{ticker}")
def sector(ticker: str, timeframe: str = "daily"):
    ticker = ticker.upper()
    if timeframe not in TIMEFRAMES:
        raise HTTPException(404, f"unknown timeframe '{timeframe}'")
    detail = _analytics.details.get((ticker, timeframe))
    if detail is None:
        raise HTTPException(404, f"no data for {ticker}/{timeframe}")
    return detail


@app.get("/api/holdings/{ticker}")
def holdings_endpoint(ticker: str, force: bool = False):
    import holdings as H

    try:
        return H.get_holdings_payload(ticker, source_mode=_store.source, force=force)
    except KeyError:
        raise HTTPException(404, f"'{ticker}' is not a tracked sector ETF")


@app.post("/api/refresh")
def refresh():
    _refresh(force=True)
    return {"ok": True, "meta": _store.get_meta()}


# ---- static frontend -------------------------------------------------------
DIST = ROOT / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/")
    def index():
        return FileResponse(DIST / "index.html")
