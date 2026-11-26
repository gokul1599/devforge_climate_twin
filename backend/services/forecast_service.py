"""Dashboard metadata, verified historical presets, and offline evaluation loader."""
from __future__ import annotations

import datetime as dt
import importlib
import json
import math
import os
from pathlib import Path
from typing import Any

import numpy as np

from backend.config import (
    ARTIFACTS_DIR,
    CHANNELS,
    LAT_COORDS,
    LON_COORDS,
    MAX_STEPS,
    MIN_STEPS,
    NC,
    NLAT,
    NLON,
    PRESETS_JSON_PATH,
    PRESETS_NPZ_PATH,
    REPORTS_DIR,
    SUPPORTED_HORIZONS,
    T_IN,
)
from backend.services.impact_service import ImpactService
from backend.services.model_service import ModelService
from backend.services.scenario_service import ScenarioService


class PresetUnavailableError(RuntimeError):
    """Raised when no verified historical initial-state preset source is accessible."""


def _doy_sincos(day_of_year: int) -> list[float]:
    theta = 2.0 * math.pi * float(day_of_year) / 365.0
    return [float(math.sin(theta)), float(math.cos(theta))]


class ForecastService:
    """Provides metadata, real historical initial-state presets, and offline validation reports."""

    def __init__(
        self,
        model_service: ModelService,
        impact_service: ImpactService | None,
        scenario_service: ScenarioService,
        *,
        artifacts_dir: Path = ARTIFACTS_DIR,
        reports_dir: Path = REPORTS_DIR,
        presets_json_path: Path = PRESETS_JSON_PATH,
        presets_npz_path: Path = PRESETS_NPZ_PATH,
        dataset_path: str | Path | None = None,
    ) -> None:
        self.model_service = model_service
        self.impact_service = impact_service
        self.scenario_service = scenario_service
        self.artifacts_dir = Path(artifacts_dir)
        self.reports_dir = Path(reports_dir)
        self.presets_json_path = Path(presets_json_path)
        self.presets_npz_path = Path(presets_npz_path)
        env_path = os.environ.get("MONSOONVERSE_DATASET_PATH", "").strip()
        self.dataset_path = Path(dataset_path) if dataset_path is not None else (Path(env_path) if env_path else None)

    def get_meta(self) -> dict[str, Any]:
        model_meta_path = self.artifacts_dir / "model_metadata.json"
        model_meta = {}
        if model_meta_path.is_file():
            raw = json.loads(model_meta_path.read_text())
            model_meta = {
                "model_name": raw.get("model_name", self.model_service.model_name),
                "params": raw.get("params"),
                "model_config": raw.get("model_config"),
                "rollout_horizon_train": raw.get("rollout_horizon_train"),
            }
        else:
            model_meta = {"model_name": self.model_service.model_name}

        regions = self.impact_service.region_definitions() if self.impact_service is not None else []
        land_mask = (
            self.impact_service.land_sea_mask.tolist() if self.impact_service is not None else None
        )
        return {
            "project": {
                "name": "MonsoonVerse",
                "subtitle": "Multiverse of Monsoon",
                "description": "Offline India regional climate forecasting & perturbation twin.",
                "attribution": "Historical fields derived from ERA5 / WeatherBench 2 reanalysis (CC BY 4.0).",
            },
            "model": model_meta,
            "grid": {
                "t_in": T_IN,
                "channels": NC,
                "nlat": NLAT,
                "nlon": NLON,
                "resolution_deg": 1.0,
                "lat": list(LAT_COORDS),
                "lon": list(LON_COORDS),
                "land_mask": land_mask,
                "orientation": "lat[0]=6.5N (south) -> lat[31]=37.5N (north); lon[0]=65.5E (west) -> lon[35]=100.5E (east)",
            },
            "channels": list(CHANNELS),
            "horizons": {
                "min": MIN_STEPS,
                "max": MAX_STEPS,
                "options": list(SUPPORTED_HORIZONS),
            },
            "regions": regions,
            "scenarios": self.scenario_service.list_scenarios(),
        }

    def _load_presets_from_netcdf(self, nc_path: Path) -> dict[str, Any]:
        if not nc_path.is_file():
            raise PresetUnavailableError(f"Configured climate dataset file not found: {nc_path}")
        if not self.presets_json_path.is_file():
            raise PresetUnavailableError(f"Preset index definition missing: {self.presets_json_path}")

        catalog = json.loads(self.presets_json_path.read_text()).get("presets", [])
        if not catalog:
            raise PresetUnavailableError("Preset catalog contains no entries")

        xr = importlib.import_module("xarray")
        presets_out: list[dict[str, Any]] = []
        with xr.open_dataset(nc_path) as ds:
            raw_times = [str(t)[:10] for t in ds.coords["time"].values]
            time_to_idx = {t: i for i, t in enumerate(raw_times)}
            data_var = ds["data"]
            for entry in catalog:
                src_date = entry["source_date"]
                idx = time_to_idx.get(src_date)
                if idx is None or idx < 2:
                    raise PresetUnavailableError(f"Date '{src_date}' unavailable in dataset {nc_path}")
                arr = np.asarray(data_var.values[idx - 2 : idx + 1], dtype=np.float32).copy()
                arr[:, 1] = np.maximum(arr[:, 1], 0.0)
                if arr.shape != (T_IN, NC, NLAT, NLON) or not np.isfinite(arr).all():
                    raise PresetUnavailableError(f"Corrupt preset window for '{src_date}' in {nc_path}")
                d = dt.date.fromisoformat(src_date)
                doy = d.timetuple().tm_yday
                presets_out.append(
                    {
                        **entry,
                        "window_dates": raw_times[idx - 2 : idx + 1],
                        "doy": doy,
                        "doy_sincos": _doy_sincos(doy),
                        "init_states": arr.tolist(),
                        "source_kind": "configured_netcdf",
                    }
                )
        return {"source": str(nc_path), "presets": presets_out}

    def get_presets(self, preset_id: str | None = None) -> dict[str, Any]:
        if self.dataset_path is not None:
            payload = self._load_presets_from_netcdf(self.dataset_path)
        else:
            if not self.presets_json_path.is_file() or not self.presets_npz_path.is_file():
                raise PresetUnavailableError(
                    "Verified historical presets are missing on disk and MONSOONVERSE_DATASET_PATH is not set."
                )
            catalog = json.loads(self.presets_json_path.read_text()).get("presets", [])
            if not catalog:
                raise PresetUnavailableError("Preset metadata file contains no historical presets.")
            presets_out: list[dict[str, Any]] = []
            with np.load(self.presets_npz_path) as npz:
                for entry in catalog:
                    pid = entry["id"]
                    if pid not in npz:
                        raise PresetUnavailableError(f"Missing array '{pid}' inside {self.presets_npz_path}")
                    arr = np.asarray(npz[pid], dtype=np.float32)
                    if arr.shape != (T_IN, NC, NLAT, NLON) or not np.isfinite(arr).all():
                        raise PresetUnavailableError(f"Invalid preset tensor shape or values for '{pid}'")
                    d = dt.date.fromisoformat(entry["source_date"])
                    doy = d.timetuple().tm_yday
                    presets_out.append(
                        {
                            **entry,
                            "doy": doy,
                            "doy_sincos": _doy_sincos(doy),
                            "init_states": arr.tolist(),
                            "source_kind": "verified_offline_sample",
                        }
                    )
            payload = {"source": str(self.presets_npz_path.name), "presets": presets_out}

        if preset_id is not None:
            filtered = [p for p in payload["presets"] if p["id"] == preset_id]
            if not filtered:
                raise KeyError(f"Preset '{preset_id}' not found")
            return {"source": payload["source"], "presets": filtered}
        return payload

    def get_evaluation(self) -> dict[str, Any]:
        comp_path = self.reports_dir / "final_model_comparison.json"
        v3_path = self.reports_dir / "validation_results_v3.json"
        if not comp_path.is_file():
            raise FileNotFoundError(f"Missing evaluation comparison report: {comp_path}")

        comp = json.loads(comp_path.read_text())
        v3_detail = json.loads(v3_path.read_text()) if v3_path.is_file() else None
        return {
            "offline_validation_notice": (
                "Offline historical validation metrics (52 windows) are separate from live inference outputs "
                "and separate from hidden judge test splits."
            ),
            "selected_model": self.model_service.model_name,
            "eval_window_count": comp.get("eval_window_count"),
            "shock_window_count": comp.get("shock_window_count"),
            "val_date_range": comp.get("val_date_range"),
            "stride_days": comp.get("stride_days"),
            "csi_aggregation_note": comp.get("csi_aggregation_note"),
            "models": comp.get("models", {}),
            "v3_summary": v3_detail.get("estimated_score_summary") if v3_detail else None,
            "v3_latency_ms": v3_detail.get("latency_ms") if v3_detail else None,
            "known_limitations": [
                "Arabian Sea monsoon-stall perturbation meets nonzero, localized, non-teleporting, and stability checks, but achieves 0% formal outward propagation rate under the strict 1.5x Day 4-8 threshold in offline evaluation.",
                "Day-8 t2m RMSE skill vs climatology is slightly negative (-0.0113), while Day-1 and Day-4 t2m and Day-1..8 precipitation, wind, pressure, and moisture beat both persistence and climatology.",
            ],
        }
