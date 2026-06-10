#!/usr/bin/env bash
# Single-command launcher for the Sector Money Flow Tracker.
#   ./run.sh            -> install deps if needed, build UI if needed, start server
#   ./run.sh --rebuild  -> force a frontend rebuild first
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-8642}"

python3 -c "import fastapi, uvicorn, yfinance, pandas, yaml" 2>/dev/null || {
  echo "Installing Python dependencies..."
  pip install -r requirements.txt
}

if [[ "${1:-}" == "--rebuild" || ! -d frontend/dist ]]; then
  echo "Building frontend..."
  (cd frontend && npm install --no-audit --no-fund && npm run build)
fi

echo "Starting Sector Money Flow Tracker on http://127.0.0.1:${PORT}"
exec python3 -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port "${PORT}"
