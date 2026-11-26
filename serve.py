"""Root entry point for the MonsoonVerse FastAPI inference & dashboard server."""
from __future__ import annotations

import os

# Enforce 4-thread CPU ceiling before torch/numpy initialize thread pools.
_THREADS = os.environ.get("MONSOONVERSE_NUM_THREADS", "4")
for _var in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ.setdefault(_var, _THREADS)

import argparse

import uvicorn

from backend.app import app

PREDICTOR = app.state.container.model_service.predictor


def main() -> None:
    parser = argparse.ArgumentParser(description="Run MonsoonVerse backend server")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
