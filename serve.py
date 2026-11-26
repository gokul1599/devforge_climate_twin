"""Root FastAPI inference server for MonsoonVerse (Round 1 official contract)."""
from __future__ import annotations

import os

# Cap CPU threads for the 4-core offline judge environment before importing torch/numpy.
_THREADS = os.environ.get("MONSOONVERSE_NUM_THREADS", "4")
for _var in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ.setdefault(_var, _THREADS)

import argparse
import base64
import json
import threading
import time
from pathlib import Path
from typing import Any

import numpy as np
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from ml.inference import MonsoonPredictor

NC, NLAT, NLON, T_IN = 6, 32, 36, 3
MIN_STEPS, MAX_STEPS = 1, 14
T2M_MIN_K, T2M_MAX_K = 233.15, 333.15
TP_MIN_MM = -1e-6
MAX_BODY_BYTES = 20 * 1024 * 1024
MAX_ELEMS = 20_000_000

REPO_ROOT = Path(__file__).resolve().parent
ARTIFACTS_DIR = REPO_ROOT / "artifacts"

# Load trained v3 model, train-only norm_stats.json, and static_fields.npz once at startup.
PREDICTOR: MonsoonPredictor | None = None
STARTUP_ERROR: str | None = None
_INFERENCE_LOCK = threading.Lock()

try:
    PREDICTOR = MonsoonPredictor(ARTIFACTS_DIR)
except Exception as exc:  # pragma: no cover - startup failure guard
    STARTUP_ERROR = f"{type(exc).__name__}: {exc}"

app = FastAPI(title="MonsoonVerse Round 1 Inference API", version="1.0.0")


class ApiValidationError(Exception):
    def __init__(self, detail: str, status_code: int = 422) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


@app.exception_handler(ApiValidationError)
async def _validation_handler(_request: Request, exc: ApiValidationError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


def _decode_array(value: Any, expect_shape: tuple[int, ...], name: str) -> np.ndarray:
    if isinstance(value, dict):
        if "b64" not in value or "shape" not in value:
            raise ApiValidationError(f"{name}: dict payload must include 'b64' and 'shape'")
        raw_shape = value["shape"]
        if not isinstance(raw_shape, (list, tuple)) or not raw_shape:
            raise ApiValidationError(f"{name}: 'shape' must be a non-empty list")
        try:
            shape = tuple(int(s) for s in raw_shape)
        except (TypeError, ValueError) as exc:
            raise ApiValidationError(f"{name}: invalid 'shape' values") from exc
        if any(s < 0 or s > 100_000 for s in shape) or int(np.prod(shape)) > MAX_ELEMS:
            raise ApiValidationError(f"{name}: array dimensions exceed limits")
        if not isinstance(value["b64"], str):
            raise ApiValidationError(f"{name}: 'b64' must be a string")
        try:
            raw_bytes = base64.b64decode(value["b64"], validate=True)
        except Exception as exc:
            raise ApiValidationError(f"{name}: invalid base64 encoding", status_code=400) from exc
        if len(raw_bytes) != int(np.prod(shape)) * 4:
            raise ApiValidationError(f"{name}: decoded byte length mismatch")
        arr = np.frombuffer(raw_bytes, dtype="<f4").reshape(shape).astype(np.float32, copy=True)
    else:
        try:
            arr = np.asarray(value, dtype=np.float32)
        except (TypeError, ValueError) as exc:
            raise ApiValidationError(f"{name}: could not parse numeric array") from exc

    if arr.shape != expect_shape:
        raise ApiValidationError(f"{name}: shape {arr.shape} != expected {expect_shape}")
    return arr


def _validate_physical_states(arr: np.ndarray, name: str, *, status_code: int = 422) -> None:
    if not np.isfinite(arr).all():
        raise ApiValidationError(f"{name}: contains NaN or Inf values", status_code=status_code)
    t2m_min, t2m_max = float(arr[:, 0].min()), float(arr[:, 0].max())
    if t2m_min < T2M_MIN_K or t2m_max > T2M_MAX_K:
        raise ApiValidationError(
            f"{name}: t2m out of physical bounds [{T2M_MIN_K}, {T2M_MAX_K}] K",
            status_code=status_code,
        )
    if float(arr[:, 1].min()) < TP_MIN_MM:
        raise ApiValidationError(f"{name}: rainfall tp must be non-negative", status_code=status_code)


def _validate_request(body: Any) -> tuple[np.ndarray, list[float], int, np.ndarray | None]:
    if not isinstance(body, dict):
        raise ApiValidationError("Request body must be a JSON object", status_code=400)
    if "init_states" not in body or "doy_sincos" not in body:
        raise ApiValidationError("Missing required field 'init_states' or 'doy_sincos'")

    init_states = _decode_array(body["init_states"], (T_IN, NC, NLAT, NLON), "init_states")
    _validate_physical_states(init_states, "init_states", status_code=422)

    raw_doy = body["doy_sincos"]
    if not isinstance(raw_doy, (list, tuple)) or len(raw_doy) != 2:
        raise ApiValidationError("doy_sincos must be a 2-element list [sin, cos]")
    try:
        doy_sincos = [float(raw_doy[0]), float(raw_doy[1])]
    except (TypeError, ValueError) as exc:
        raise ApiValidationError("doy_sincos entries must be numeric") from exc
    if not all(np.isfinite(v) for v in doy_sincos):
        raise ApiValidationError("doy_sincos entries must be finite")
    norm_sq = doy_sincos[0] ** 2 + doy_sincos[1] ** 2
    if not (0.5 <= norm_sq <= 1.5):
        raise ApiValidationError(f"doy_sincos must lie near unit circle (norm^2={norm_sq:.4f})")

    steps_raw = body.get("steps", 10)
    if isinstance(steps_raw, bool) or not isinstance(steps_raw, int):
        raise ApiValidationError("steps must be an integer")
    if steps_raw < MIN_STEPS or steps_raw > MAX_STEPS:
        raise ApiValidationError(f"steps must be between {MIN_STEPS} and {MAX_STEPS}")

    raw_pert = body.get("perturbation")
    perturbation: np.ndarray | None = None
    if raw_pert is not None:
        perturbation = _decode_array(raw_pert, (NC, NLAT, NLON), "perturbation")
        if not np.isfinite(perturbation).all():
            raise ApiValidationError("perturbation: contains NaN or Inf values")
        _validate_physical_states((init_states[-1] + perturbation)[None], "perturbed init_states[-1]")

    return init_states, doy_sincos, steps_raw, perturbation


@app.post("/health")
def health() -> JSONResponse:
    if PREDICTOR is None:
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "detail": STARTUP_ERROR or "Model not loaded"},
        )
    return JSONResponse(
        status_code=200,
        content={"status": "ready", "model_name": PREDICTOR.model_name},
    )


@app.post("/simulate")
async def simulate_endpoint(request: Request) -> JSONResponse:
    if PREDICTOR is None:
        return JSONResponse(
            status_code=503,
            content={"detail": STARTUP_ERROR or "Service not ready"},
        )

    raw_bytes = await request.body()
    if len(raw_bytes) > MAX_BODY_BYTES:
        raise ApiValidationError("Request payload exceeds 20 MB limit", status_code=413)
    try:
        body = json.loads(raw_bytes)
    except Exception as exc:
        raise ApiValidationError("Malformed JSON request body", status_code=400) from exc

    init_states, doy_sincos, steps, perturbation = _validate_request(body)

    t0 = time.perf_counter()
    with _INFERENCE_LOCK:
        rollout = PREDICTOR.predict_rollout(init_states, doy_sincos, steps, perturbation)
    _validate_physical_states(rollout, "rollout", status_code=500)
    inference_ms = (time.perf_counter() - t0) * 1000.0

    return JSONResponse(
        status_code=200,
        content={
            "rollout": np.asarray(rollout, dtype=np.float32).tolist(),
            "inference_ms": round(float(inference_ms), 3),
        },
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Run MonsoonVerse Round 1 inference server")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")
