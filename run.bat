@echo off
echo Starting MemoryMesh Backend on http://127.0.0.1:8000 ...
start "MemoryMesh Backend" cmd /k "python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload"

echo Starting MemoryMesh Frontend on http://127.0.0.1:5173 ...
start "MemoryMesh Frontend" cmd /k "cd frontend && npm run dev"

echo Both servers launched. Open http://127.0.0.1:5173 in your browser.
