"""Dynamic scenario perturbation builder using official physical box definitions."""
from __future__ import annotations

import numpy as np

from backend.config import NC, NLAT, NLON, REGION_MAP, SCENARIOS
from backend.utils.grid import ApiValidationError, box_mask, validate_physical_states


class ScenarioService:
    """Constructs [6, 32, 36] physical perturbation tensors dynamically from latest input state."""

    @staticmethod
    def list_scenarios() -> list[dict]:
        return [dict(item) for item in SCENARIOS]

    @staticmethod
    def _extract_last_frame(init_states: np.ndarray) -> np.ndarray:
        arr = np.asarray(init_states, dtype=np.float32)
        if arr.shape == (NC, NLAT, NLON):
            frame = arr
        elif arr.ndim == 4 and arr.shape[1:] == (NC, NLAT, NLON) and arr.shape[0] >= 1:
            frame = arr[-1]
        else:
            raise ApiValidationError(
                f"init_states must have shape (3, {NC}, {NLAT}, {NLON}) or ({NC}, {NLAT}, {NLON}); got {arr.shape}"
            )
        validate_physical_states(frame[None], "latest_init_frame")
        return frame

    def build_perturbation(self, scenario_id: str, init_states: np.ndarray) -> np.ndarray | None:
        """Build exact [6, 32, 36] physical perturbation array for the requested scenario."""
        last_frame = self._extract_last_frame(init_states)

        if scenario_id == "normal_baseline":
            return None

        delta = np.zeros((NC, NLAT, NLON), dtype=np.float32)
        if scenario_id == "zero_perturbation":
            return delta

        if scenario_id == "warm_bay_of_bengal":
            box = REGION_MAP["bay_of_bengal"]
            mask = box_mask(box.lat_min, box.lat_max, box.lon_min, box.lon_max)
            delta[0, mask] = 3.0
            delta[5, mask] = 0.15 * last_frame[5, mask]
            return delta

        if scenario_id == "arabian_sea_wind_reduction":
            box = REGION_MAP["arabian_sea"]
            mask = box_mask(box.lat_min, box.lat_max, box.lon_min, box.lon_max)
            delta[2, mask] = -0.40 * last_frame[2, mask]
            delta[3, mask] = -0.40 * last_frame[3, mask]
            return delta

        raise ApiValidationError(f"Unknown scenario_id '{scenario_id}'", status_code=422)
