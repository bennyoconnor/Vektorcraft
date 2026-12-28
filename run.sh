#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-8080}"
echo "Starting VektorCraft Studio on http://localhost:${PORT}"
exec python3 -m uvicorn backend.main:app --host 0.0.0.0 --port "${PORT}"
