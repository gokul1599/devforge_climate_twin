"""Request and response schemas and strict payload validators."""
from __future__ import annotations

from typing import Any

import numpy as np
from pydantic import BaseModel, Field

from backend.config import DOY_NORM_MAX_SQ, DOY_NORM_MIN_SQ, MAX_STEPS, MIN_STEPS, NC, NLAT, NLON, T_IN
from backend.utils.grid import ApiValidationError, decode_tensor, validate_physical_states


class PerturbationRequest(BaseModel):
    scenario_id: str = Field(..., description="Scenario identifier")
    init_states: Any = Field(..., description="Input states [3, 6, 32, 36] or latest frame [6, 32, 36]")


class ImpactRequest(BaseModel):
    rollout: Any = Field(..., description="Forecast rollout [steps, 6, 32, 36]")
    baseline_rollout: Any | None = Field(default=None, description="Optional baseline [steps, 6, 32, 36]")


def validate_simulate_payload(body: Any) -> tuple[np.ndarray, list[float], int, np.ndarray | None]:
    """Validate an incoming /simulate JSON dictionary strictly against the Round 1 contract."""
    if not isinstance(body, dict):
        raise ApiValidationError("Request body must be a JSON object", status_code=400)
    if "init_states" not in body or "doy_sincos" not in body:
        raise ApiValidationError("Missing required field 'init_states' or 'doy_sincos'")

    init_states = decode_tensor(body["init_states"], (T_IN, NC, NLAT, NLON), "init_states")
    validate_physical_states(init_states, "init_states", status_code=422)

    raw_doy = body["doy_sincos"]
    if not isinstance(raw_doy, (list, tuple)) or len(raw_doy) != 2:
        raise ApiValidationError("doy_sincos must be a 2-element list [sin, cos]")
    if any(isinstance(v, bool) for v in raw_doy):
        raise ApiValidationError("doy_sincos entries must be numeric")
    try:
        doy_sincos = [float(raw_doy[0]), float(raw_doy[1])]
    except (TypeError, ValueError) as exc:
        raise ApiValidationError("doy_sincos entries must be numeric") from exc
    if not all(np.isfinite(v) for v in doy_sincos):
        raise ApiValidationError("doy_sincos entries must be finite")
    norm_sq = doy_sincos[0] ** 2 + doy_sincos[1] ** 2
    if not (DOY_NORM_MIN_SQ <= norm_sq <= DOY_NORM_MAX_SQ):
        raise ApiValidationError(f"doy_sincos must lie near unit circle (norm^2={norm_sq:.4f})")

    steps_raw = body.get("steps", 10)
    if isinstance(steps_raw, bool) or not isinstance(steps_raw, int):
        raise ApiValidationError("steps must be an integer")
    if steps_raw < MIN_STEPS or steps_raw > MAX_STEPS:
        raise ApiValidationError(f"steps must be between {MIN_STEPS} and {MAX_STEPS}")

    raw_pert = body.get("perturbation")
    perturbation: np.ndarray | None = None
    if raw_pert is not None:
        perturbation = decode_tensor(raw_pert, (NC, NLAT, NLON), "perturbation")
        if not np.isfinite(perturbation).all():
            raise ApiValidationError("perturbation: contains NaN or Inf values")
        validate_physical_states((init_states[-1] + perturbation)[None], "perturbed init_states[-1]")

    return init_states, doy_sincos, steps_raw, perturbation


def validate_rollout_array(raw: Any, name: str = "rollout") -> np.ndarray:
    """Decode and validate an arbitrary-step [steps, 6, 32, 36] forecast array."""
    try:
        arr = np.asarray(raw, dtype=np.float32)
    except (TypeError, ValueError) as exc:
        raise ApiValidationError(f"{name}: could not parse numeric array") from exc
    if arr.ndim != 4 or arr.shape[1:] != (NC, NLAT, NLON):
        raise ApiValidationError(f"{name}: expected shape [steps, {NC}, {NLAT}, {NLON}], got {arr.shape}")
    if arr.shape[0] < MIN_STEPS or arr.shape[0] > MAX_STEPS:
        raise ApiValidationError(f"{name}: step count must be between {MIN_STEPS} and {MAX_STEPS}")
    validate_physical_states(arr, name, status_code=422)
    return arr
