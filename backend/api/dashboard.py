"""Dashboard API endpoints for status, metadata, presets, scenarios, impacts, and evaluation."""
from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse

from backend.config import MAX_BODY_BYTES
from backend.schemas.forecast import validate_rollout_array
from backend.services.forecast_service import PresetUnavailableError
from backend.utils.grid import ApiValidationError

router = APIRouter(prefix="/api", tags=["dashboard"])


@router.get("/status")
def get_status(request: Request) -> JSONResponse:
    """Return runtime status of model, static fields, device, CPU threads, and readiness."""
    container: Any = request.app.state.container
    status = container.model_service.status_dict()
    if container.static_error:
        status["static_fields_loaded"] = False
        status["static_error"] = container.static_error
        status["ready"] = False
        status["status"] = "not_ready"
    return JSONResponse(status_code=200, content=status)


@router.get("/meta")
def get_meta(request: Request) -> JSONResponse:
    """Return shared project, model, grid, variable, horizon, region, and scenario metadata."""
    container: Any = request.app.state.container
    return JSONResponse(status_code=200, content=container.forecast_service.get_meta())


@router.get("/presets")
def get_presets(request: Request, preset_id: str | None = Query(default=None)) -> JSONResponse:
    """Return verified historical three-day initial-state windows."""
    container: Any = request.app.state.container
    try:
        payload = container.forecast_service.get_presets(preset_id=preset_id)
    except PresetUnavailableError as exc:
        return JSONResponse(status_code=503, content={"detail": str(exc)})
    except KeyError as exc:
        return JSONResponse(status_code=404, content={"detail": str(exc).strip("'")})
    return JSONResponse(status_code=200, content=payload)


@router.get("/evaluation")
def get_evaluation(request: Request) -> JSONResponse:
    """Return historical offline validation metrics for v1, v2, and selected v3 models."""
    container: Any = request.app.state.container
    try:
        payload = container.forecast_service.get_evaluation()
    except FileNotFoundError as exc:
        return JSONResponse(status_code=503, content={"detail": str(exc)})
    return JSONResponse(status_code=200, content=payload)


@router.post("/perturbation")
async def build_perturbation(request: Request) -> JSONResponse:
    """Build a dynamic physical [6, 32, 36] scenario perturbation from actual input states."""
    container: Any = request.app.state.container
    raw_bytes = await request.body()
    if len(raw_bytes) > MAX_BODY_BYTES:
        raise ApiValidationError("Request payload exceeds 20 MB limit", status_code=413)
    try:
        body = json.loads(raw_bytes)
    except Exception as exc:
        raise ApiValidationError("Malformed JSON request body", status_code=400) from exc

    if not isinstance(body, dict) or "scenario_id" not in body or "init_states" not in body:
        raise ApiValidationError("Request body must include 'scenario_id' and 'init_states'")

    scenario_id = str(body["scenario_id"])
    perturbation = container.scenario_service.build_perturbation(scenario_id, body["init_states"])
    return JSONResponse(
        status_code=200,
        content={
            "scenario_id": scenario_id,
            "perturbation": perturbation.tolist() if perturbation is not None else None,
        },
    )


@router.post("/impacts")
async def compute_impacts(request: Request) -> JSONResponse:
    """Compute regional statistics across all four domains from an actual forecast rollout."""
    container: Any = request.app.state.container
    if container.impact_service is None:
        return JSONResponse(
            status_code=503,
            content={"detail": container.static_error or "Regional impact static mask unavailable"},
        )

    raw_bytes = await request.body()
    if len(raw_bytes) > MAX_BODY_BYTES:
        raise ApiValidationError("Request payload exceeds 20 MB limit", status_code=413)
    try:
        body = json.loads(raw_bytes)
    except Exception as exc:
        raise ApiValidationError("Malformed JSON request body", status_code=400) from exc

    if not isinstance(body, dict) or "rollout" not in body:
        raise ApiValidationError("Request body must include 'rollout'")

    rollout = validate_rollout_array(body["rollout"], "rollout")
    baseline_raw = body.get("baseline_rollout")
    baseline = validate_rollout_array(baseline_raw, "baseline_rollout") if baseline_raw is not None else None
    if baseline is not None and baseline.shape != rollout.shape:
        raise ApiValidationError(
            f"baseline_rollout shape {baseline.shape} != rollout shape {rollout.shape}"
        )

    impacts = container.impact_service.compute_impacts(rollout, baseline)
    return JSONResponse(status_code=200, content=impacts)
