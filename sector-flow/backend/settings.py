"""Load config.yaml and expose constants shared across the backend."""
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config.yaml"
CACHE_DIR = Path(__file__).resolve().parent / "cache"
DB_PATH = CACHE_DIR / "market.db"

SECTORS = {
    "XLK": "Technology",
    "XLF": "Financials",
    "XLE": "Energy",
    "XLV": "Health Care",
    "XLI": "Industrials",
    "XLP": "Consumer Staples",
    "XLY": "Consumer Discretionary",
    "XLU": "Utilities",
    "XLB": "Materials",
    "XLRE": "Real Estate",
    "XLC": "Communication Services",
}
BENCHMARK = "SPY"
ALL_TICKERS = list(SECTORS) + [BENCHMARK]

TIMEFRAMES = ("daily", "weekly", "monthly")


def load_config() -> dict:
    with open(CONFIG_PATH) as f:
        return yaml.safe_load(f)
