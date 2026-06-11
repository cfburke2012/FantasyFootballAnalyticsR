# Sector Money Flow Tracker

A local web app that visualizes capital rotation across the 11 GICS sectors
(SPDR ETFs: XLK, XLF, XLE, XLV, XLI, XLP, XLY, XLU, XLB, XLRE, XLC) against
SPY, on daily / weekly / monthly timeframes. It answers one question at a
glance: **where is money flowing in, where is it flowing out, and is the
rotation accelerating or decelerating?**

## Quick start

```bash
cd sector-flow
./run.sh
# open http://127.0.0.1:8642
```

That is the single launch command. It installs Python deps if missing, builds
the frontend if `frontend/dist` is absent (a prebuilt bundle is committed, so
Node is **not** required just to run), and starts the FastAPI server. Use
`PORT=9000 ./run.sh` to change the port, `./run.sh --rebuild` after frontend
edits.

First launch fetches ~10 years of daily OHLCV for 12 tickers from Yahoo
Finance (no API key) and caches it in SQLite (`backend/cache/market.db`).
Subsequent launches start in ~2 seconds from cache; a fresh pull happens when
the cache is older than `cache_max_age_hours` (config) or when you hit
**⟳ Refresh**.

## Real-time caveat (read this)

Yahoo Finance is **delayed data, not true real-time**: intraday quotes lag by
roughly 15 minutes, and the volume for the in-progress session is incomplete
until the close. The app re-pulls automatically every `auto_refresh_minutes`
(default 15 — polling faster adds nothing) and on demand via Refresh, so
during market hours you see today's bar-in-progress at ~15-min delay. True
tick-level real-time requires a paid feed (Polygon, databento, etc.), which
this project deliberately avoids (no paid APIs, no keys). For a
daily/weekly/monthly rotation tool, end-of-day granularity is the signal
anyway.

## Views

- **Heatmap** — sectors × time; color = net signed dollar flow scaled by each
  sector's average dollar volume (±3 capped). Green in, red out.
- **Leaderboard** — sectors ranked by composite flow score, with net flow,
  CMF, RS momentum, relative volume, price change, and divergence badges.
- **Rotation quadrant (RRG-style)** — x = relative strength vs SPY, y =
  momentum of that relative strength, with a trailing tail per sector.
  Leading / Weakening / Lagging / Improving quadrants.
- **Drill-down** — click any sector: price + volume, signed dollar flow bars,
  CMF(20), OBV with rate-of-change, RS line vs SPY, and (when available)
  share-count-based creation/redemption flow.
- **Divergence flags** — automatic detection of price rising while money flow
  deteriorates (bearish) or price falling while money flows in (bullish).
- **Holdings page** — double-click any sector (heatmap or leaderboard), or use
  the ⊞ Holdings button in the drill-down, to open `#/holdings/<TICKER>`: the
  ETF's constituents with fund weight and 1-day / 1-week / 1-month / YTD /
  1-year price returns, sortable by any column, with the ETF itself and SPY
  pinned on top as benchmarks. Constituents come from SSGA's published daily
  holdings file (full list, no key needed), falling back to Yahoo's top-10
  list, then to a clearly-labeled static demo snapshot when offline. Holding
  prices are a batch yfinance download (2y daily closes, adjusted), cached
  for 12h per sector.

## How each metric is computed

All indicators are computed on properly aggregated OHLCV bars per timeframe
(weekly = open first / high max / low min / close last / volume sum, labeled
by Friday; monthly likewise by month-end) — never sampled closes.
`backend/verify_resample.py` programmatically spot-checks bars against the
daily data and prints PASS/FAIL; `backend/tests/` unit-tests the metric
functions (`pytest backend/tests -q`).

| Metric | Definition |
|---|---|
| **Signed dollar flow** | `sign(Δclose) × volume × (H+L+C)/3` per day (typical price approximates VWAP, which Yahoo doesn't provide). Weekly/monthly values are **sums of the daily series** within each period. |
| **CMF (20)** | Chaikin Money Flow on the active timeframe's bars: `Σ₍₂₀₎(MFM × vol) / Σ₍₂₀₎vol`, `MFM = ((C−L)−(H−C))/(H−L)` (0 when H=L). |
| **OBV & RoC** | OBV = cumulative `sign(Δclose) × volume`. RoC = `(OBV_t − OBV_{t−k}) / (avg20 volume × k)` — net accumulation speed in "average bars of volume"; rising = accelerating. |
| **RS vs SPY** | Price ratio close/SPY (indexed to 100 at view start). Rotation signal = z-score of the ratio's k-bar rate of change. |
| **Relative volume** | Bar volume ÷ 20-bar average volume. |
| **RRG coordinates** | `RS-Ratio = 100 + z(RS vs its rolling window)`, `RS-Momentum = 100 + z(smoothed Δ RS-Ratio)`. A JdK-style approximation (the exact JdK formula is proprietary). |
| **Share-count flow** | `Δ shares outstanding × price` ≈ ETF creation/redemption (the closest thing to true fund flow). Source: yfinance `get_shares_full`. |

### Composite flow score

```
Composite = Σ wᵢ · zᵢ     (weights normalized to sum to 1, each z clipped to ±3)
```

| Component | Default weight | What it captures |
|---|---|---|
| `dollar_flow` | 0.30 | z of net signed dollar volume over the scoring lookback |
| `cmf` | 0.25 | z of CMF(20) |
| `obv_roc` | 0.20 | z of OBV rate-of-change |
| `rs_momentum` | 0.25 | z of RS-vs-SPY momentum (the rotation signal) |

Each z-score is computed against the sector's **own trailing history**
(window per timeframe in `config.yaml → zscore_window`), so the score reads
"unusual for this sector", not "big vs other sectors". The full formula is in
the UI under **ⓘ Methodology**. Weights and every lookback live in
**`config.yaml`** — edit and hit Refresh (or restart).

### Divergence rules

Over the divergence lookback (config): **bearish** = price up ≥ 2% while CMF
deteriorated (and is ≤ ~0) and net flow or OBV-RoC is negative; **bullish** is
the mirror. Each flag shows the underlying numbers so you can audit it.

## Data sources, fallbacks, and known limitations

Resolution order on every (re)load: fresh cache → live Yahoo fetch → stale
cache → deterministic synthetic sample data. The active source, last-fetch
age, and latest-bar date are always visible in the header badge; stale-cache
and sample modes show an explicit warning banner. **Sample mode exists so the
app still demonstrates end-to-end in network-restricted environments — it is
clearly labeled and never silently substituted.**

Known limitations, stated plainly:

- **Delayed quotes** — see the real-time caveat above.
- **Yahoo volume quirks** — intraday volume for the current session is
  incomplete until ~30–60 min after the close; occasional vendor restatements
  of volume happen. Daily+ signals are robust to this; don't read the last
  cell of the heatmap as final until the session closes.
- **Signed dollar volume is a proxy** — it tags each day's *entire* dollar
  volume with the day's direction. It is a standard, transparent proxy for
  net flow, not actual buy/sell imbalance (which requires tick data).
- **Share-count flows are best-effort** — yfinance's shares-outstanding
  history (`get_shares_full`) is sparse or missing for many ETFs and lags by
  days. When unavailable the drill-down says so explicitly and the rest of
  the app is unaffected. This is the only metric that degrades.
- **XLC/XLRE shorter history** — XLRE launched 2015, XLC 2018; monthly
  z-scores for them warm up on less history (min-period guards prevent
  garbage values).
- **Market holidays / missing days** are handled by aggregating whatever
  sessions exist in each period; no forward-filling of prices into fake bars.

## Architecture & extending

```
sector-flow/
├── config.yaml              # weights, lookbacks, windows, refresh policy
├── run.sh                   # single launch command
├── backend/
│   ├── settings.py          # tickers, paths, config loader
│   ├── data.py              # fetch + SQLite cache + fallback (I/O lives here only)
│   ├── sample_data.py       # deterministic offline dataset
│   ├── metrics.py           # pure metric functions (no I/O — unit-testable)
│   ├── analytics.py         # composes metrics into precomputed API payloads
│   ├── holdings.py          # ETF constituents (SSGA → Yahoo top-10 → demo) + returns
│   ├── app.py               # FastAPI: /api/meta, /api/dashboard/{tf},
│   │                        #          /api/sector/{ticker}, /api/holdings/{ticker},
│   │                        #          /api/refresh
│   ├── verify_resample.py   # aggregation spot-check (run it yourself)
│   └── tests/               # pytest unit tests for metrics
└── frontend/                # React + Recharts SPA (Vite); dist/ committed
```

The layers are strictly separated: **data** (only place that touches the
network/disk) → **metrics** (pure pandas functions) → **analytics** (payload
assembly) → **API** → **UI** (renders precomputed JSON; no client-side math
beyond formatting). To add a metric: implement it in `metrics.py` (+ a test),
wire it into `analytics.py`, and add a chart/column in the frontend. To add a
ticker universe, edit `SECTORS` in `settings.py`. To change scoring, edit
`config.yaml` only.
