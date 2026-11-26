"""Grid coordinate, mask, and array validation utilities."""
from __future__ import annotations

import base64
from pathlib import Path
from typing import Any

import numpy as np

from backend.config import (
    LAND_MASK_THRESHOLD,
    LAT_COORDS,
    LON_COORDS,
    MAX_ELEMS,
    NLAT,
    NLON,
    STATIC_FIELDS_PATH,
    T2M_MAX_K,
    T2M_MIN_K,
    TP_MIN_MM,
    RegionSpec,
)


class ApiValidationError(Exception):
    """Structured HTTP validation error returned with JSON detail."""

    def __init__(self, detail: str, status_code: int = 422) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def lat_array() -> np.ndarray:
    return np.asarray(LAT_COORDS, dtype=np.float32)


def lon_array() -> np.ndarray:
    return np.asarray(LON_COORDS, dtype=np.float32)


def box_mask(lat_min: float, lat_max: float, lon_min: float, lon_max: float) -> np.ndarray:
    """Boolean [32, 36] grid mask selecting cell centres inside the bounding box."""
    lats = lat_array()
    lons = lon_array()
    return ((lats >= lat_min) & (lats <= lat_max))[:, None] & ((lons >= lon_min) & (lons <= lon_max))[None, :]


def load_land_sea_mask(static_path: Path = STATIC_FIELDS_PATH) -> np.ndarray:
    """Load [32, 36] land-sea mask float32 array from bundled static_fields.npz."""
    if not static_path.is_file():
        raise FileNotFoundError(f"Missing static fields file: {static_path}")
    with np.load(static_path) as data:
        if "static" not in data:
            raise ValueError(f"Missing 'static' key in {static_path}")
        static = np.asarray(data["static"], dtype=np.float32)
    if static.ndim != 3 or static.shape[1:] != (NLAT, NLON):
        raise ValueError(f"Unexpected static shape {static.shape}")
    return static[0].astype(np.float32, copy=True)


def region_mask(region: RegionSpec, land_sea_mask: np.ndarray | None) -> np.ndarray:
    """Build final boolean [32, 36] mask for a region, applying land mask if configured."""
    mask = box_mask(region.lat_min, region.lat_max, region.lon_min, region.lon_max)
    if region.land_only:
        if land_sea_mask is None:
            raise ValueError(f"Region '{region.id}' requires land-sea mask")
        mask = mask & (land_sea_mask >= LAND_MASK_THRESHOLD)
    return mask


def decode_tensor(value: Any, expect_shape: tuple[int, ...], name: str) -> np.ndarray:
    """Decode nested JSON numeric lists or {'b64', 'shape'} compact arrays."""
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


def validate_physical_states(arr: np.ndarray, name: str, *, status_code: int = 422) -> None:
    """Validate finiteness and physical variable ranges across [T, 6, 32, 36]."""
    if not np.isfinite(arr).all():
        raise ApiValidationError(f"{name}: contains NaN or Inf values", status_code=status_code)
    t2m_min = float(arr[:, 0].min())
    t2m_max = float(arr[:, 0].max())
    if t2m_min < T2M_MIN_K or t2m_max > T2M_MAX_K:
        raise ApiValidationError(
            f"{name}: t2m out of physical bounds [{T2M_MIN_K}, {T2M_MAX_K}] K",
            status_code=status_code,
        )
    if float(arr[:, 1].min()) < TP_MIN_MM:
        raise ApiValidationError(f"{name}: rainfall tp must be non-negative", status_code=status_code)
