#!/usr/bin/env bash
set -euo pipefail

echo "Starting MemoryMesh Backend (http://127.0.0.1:8000)..."
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload &
BACK_PID=$!

echo "Starting MemoryMesh Frontend (http://127.0.0.1:5173)..."
(cd frontend && npm run dev) &
FRONT_PID=$!

trap 'kill $BACK_PID $FRONT_PID 2>/dev/null || true' EXIT
wait
