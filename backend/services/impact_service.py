"""Regional impact calculation service using shared domain regions and land-sea mask."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from backend.config import HEAVY_RAIN_THRESHOLD_MM, REGIONS, STATIC_FIELDS_PATH
from backend.utils.grid import load_land_sea_mask, region_mask


class ImpactService:
    """Computes physical statistics across the four MonsoonVerse regions from live model rollouts."""

    def __init__(self, static_path: Path = STATIC_FIELDS_PATH) -> None:
        self.static_path = Path(static_path)
        self.land_sea_mask = load_land_sea_mask(self.static_path)
        self.region_masks: dict[str, np.ndarray] = {
            reg.id: region_mask(reg, self.land_sea_mask) for reg in REGIONS
        }

    def region_definitions(self) -> list[dict[str, Any]]:
        """Return region metadata including exact included cell count and mask coordinates."""
        out: list[dict[str, Any]] = []
        for reg in REGIONS:
            mask = self.region_masks[reg.id]
            d = reg.to_dict()
            d["cell_count"] = int(mask.sum())
            out.append(d)
        return out

    @staticmethod
    def _day_stats(frame: np.ndarray, mask: np.ndarray) -> dict[str, float | int]:
        t2m_k = frame[0][mask]
        tp = frame[1][mask]
        u10 = frame[2][mask]
        v10 = frame[3][mask]
        msl = frame[4][mask]
        tcwv = frame[5][mask]
        wind_speed = np.sqrt(u10 * u10 + v10 * v10)
        mean_t2m_k = float(t2m_k.mean())
        return {
            "cell_count": int(mask.sum()),
            "mean_t2m_k": round(mean_t2m_k, 4),
            "mean_t2m_c": round(mean_t2m_k - 273.15, 4),
            "mean_tp": round(float(tp.mean()), 4),
            "max_tp": round(float(tp.max()), 4),
            "heavy_rain_cells": int((tp > HEAVY_RAIN_THRESHOLD_MM).sum()),
            "mean_wind_speed": round(float(wind_speed.mean()), 4),
            "mean_msl_hpa": round(float(msl.mean()) / 100.0, 4),
            "mean_tcwv": round(float(tcwv.mean()), 4),
        }

    def compute_impacts(
        self,
        rollout: np.ndarray,
        baseline_rollout: np.ndarray | None = None,
    ) -> dict[str, Any]:
        """Compute per-day and horizon-mean regional metrics (and delta vs baseline if provided)."""
        if baseline_rollout is not None and baseline_rollout.shape != rollout.shape:
            raise ValueError(
                f"baseline_rollout shape {baseline_rollout.shape} != rollout shape {rollout.shape}"
            )

        steps = int(rollout.shape[0])
        regions_payload: dict[str, Any] = {}

        for reg in REGIONS:
            mask = self.region_masks[reg.id]
            daily: list[dict[str, Any]] = []
            for day_idx in range(steps):
                cur = self._day_stats(rollout[day_idx], mask)
                entry: dict[str, Any] = {"day": day_idx + 1, **cur}
                if baseline_rollout is not None:
                    base = self._day_stats(baseline_rollout[day_idx], mask)
                    entry["diff_vs_baseline"] = {
                        "mean_t2m_c": round(float(cur["mean_t2m_c"]) - float(base["mean_t2m_c"]), 4),
                        "mean_tp": round(float(cur["mean_tp"]) - float(base["mean_tp"]), 4),
                        "heavy_rain_cells": int(cur["heavy_rain_cells"]) - int(base["heavy_rain_cells"]),
                        "mean_wind_speed": round(
                            float(cur["mean_wind_speed"]) - float(base["mean_wind_speed"]),
                            4,
                        ),
                        "mean_tcwv": round(float(cur["mean_tcwv"]) - float(base["mean_tcwv"]), 4),
                    }
                else:
                    entry["diff_vs_baseline"] = None
                daily.append(entry)

            summary = {
                "cell_count": int(mask.sum()),
                "mean_t2m_k": round(float(np.mean([d["mean_t2m_k"] for d in daily])), 4),
                "mean_t2m_c": round(float(np.mean([d["mean_t2m_c"] for d in daily])), 4),
                "mean_tp": round(float(np.mean([d["mean_tp"] for d in daily])), 4),
                "heavy_rain_cells_total": int(sum(int(d["heavy_rain_cells"]) for d in daily)),
                "heavy_rain_cells_final_day": int(daily[-1]["heavy_rain_cells"]),
                "mean_wind_speed": round(float(np.mean([d["mean_wind_speed"] for d in daily])), 4),
                "mean_tcwv": round(float(np.mean([d["mean_tcwv"] for d in daily])), 4),
            }
            if baseline_rollout is not None:
                summary["diff_vs_baseline"] = {
                    "mean_t2m_c": round(
                        float(np.mean([d["diff_vs_baseline"]["mean_t2m_c"] for d in daily])),
                        4,
                    ),
                    "mean_tp": round(
                        float(np.mean([d["diff_vs_baseline"]["mean_tp"] for d in daily])),
                        4,
                    ),
                    "heavy_rain_cells_total": int(
                        sum(int(d["diff_vs_baseline"]["heavy_rain_cells"]) for d in daily)
                    ),
                    "heavy_rain_cells_final_day": int(daily[-1]["diff_vs_baseline"]["heavy_rain_cells"]),
                    "mean_wind_speed": round(
                        float(np.mean([d["diff_vs_baseline"]["mean_wind_speed"] for d in daily])),
                        4,
                    ),
                }
            else:
                summary["diff_vs_baseline"] = None

            regions_payload[reg.id] = {
                **reg.to_dict(),
                "cell_count": int(mask.sum()),
                "summary": summary,
                "daily": daily,
            }

        return {"steps": steps, "regions": regions_payload}
