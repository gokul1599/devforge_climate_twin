"""Official Round 1 inference endpoints (/health and /simulate)."""
from __future__ import annotations

import json
from typing import Any

import numpy as np
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from backend.config import MAX_BODY_BYTES
from backend.schemas.forecast import validate_simulate_payload
from backend.utils.grid import ApiValidationError

router = APIRouter(tags=["official"])


@router.post("/health")
def health(request: Request) -> JSONResponse:
    """Report model readiness and exact loaded model name."""
    container: Any = request.app.state.container
    model_service = container.model_service
    if not model_service.is_ready:
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "detail": model_service.startup_error or "Model not loaded"},
        )
    return JSONResponse(
        status_code=200,
        content={"status": "ready", "model_name": model_service.model_name},
    )


@router.post("/simulate")
async def simulate(request: Request) -> JSONResponse:
    """Execute physical-unit autoregressive monsoon rollout using loaded v3 predictor."""
    container: Any = request.app.state.container
    model_service = container.model_service
    if not model_service.is_ready:
        return JSONResponse(
            status_code=503,
            content={"detail": model_service.startup_error or "Service not ready"},
        )

    raw_bytes = await request.body()
    if len(raw_bytes) > MAX_BODY_BYTES:
        raise ApiValidationError("Request payload exceeds 20 MB limit", status_code=413)
    try:
        body = json.loads(raw_bytes)
    except Exception as exc:
        raise ApiValidationError("Malformed JSON request body", status_code=400) from exc

    init_states, doy_sincos, steps, perturbation = validate_simulate_payload(body)
    rollout, inference_ms = model_service.simulate(init_states, doy_sincos, steps, perturbation)

    return JSONResponse(
        status_code=200,
        content={
            "rollout": np.asarray(rollout, dtype=np.float32).tolist(),
            "inference_ms": inference_ms,
        },
    )
