"""Backend configuration, shared domain grid constants, regions, and scenarios."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = Path(os.environ.get("MONSOONVERSE_ARTIFACTS_DIR", str(REPO_ROOT / "artifacts")))
REPORTS_DIR = Path(os.environ.get("MONSOONVERSE_REPORTS_DIR", str(REPO_ROOT / "reports")))
PRESETS_JSON_PATH = ARTIFACTS_DIR / "historical_presets.json"
PRESETS_NPZ_PATH = ARTIFACTS_DIR / "historical_presets.npz"
STATIC_FIELDS_PATH = ARTIFACTS_DIR / "static_fields.npz"
DATASET_PATH_ENV = os.environ.get("MONSOONVERSE_DATASET_PATH", "")

NUM_THREADS = int(os.environ.get("MONSOONVERSE_NUM_THREADS", "4"))
EXPECTED_MODEL_NAME = "MonsoonVerse-LocalResNet-v3"

# Official Round 1 grid & tensor dimensions
NC = 6
NLAT = 32
NLON = 36
T_IN = 3
MIN_STEPS = 1
MAX_STEPS = 14
DEFAULT_STEPS = 10
SUPPORTED_HORIZONS = (1, 4, 8, 10, 14)

LAT_MIN = 6.5
LAT_MAX = 37.5
LON_MIN = 65.5
LON_MAX = 100.5
LAT_COORDS: tuple[float, ...] = tuple(LAT_MIN + float(i) for i in range(NLAT))
LON_COORDS: tuple[float, ...] = tuple(LON_MIN + float(j) for j in range(NLON))

# Physical validity & payload limits
T2M_MIN_K = 233.15
T2M_MAX_K = 333.15
TP_MIN_MM = -1e-6
HEAVY_RAIN_THRESHOLD_MM = 10.0
MAX_BODY_BYTES = 20 * 1024 * 1024
MAX_ELEMS = 20_000_000
DOY_NORM_MIN_SQ = 0.5
DOY_NORM_MAX_SQ = 1.5
LAND_MASK_THRESHOLD = 0.5

# CORS origins for local React/Vite frontend development
DEFAULT_CORS_ORIGINS: list[str] = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def get_cors_origins() -> list[str]:
    extra = os.environ.get("MONSOONVERSE_CORS_ORIGINS", "").strip()
    if not extra:
        return list(DEFAULT_CORS_ORIGINS)
    return list(dict.fromkeys([*DEFAULT_CORS_ORIGINS, *(o.strip() for o in extra.split(",") if o.strip())]))


CHANNELS: tuple[dict[str, Any], ...] = (
    {
        "index": 0,
        "id": "t2m",
        "name": "2m Temperature",
        "unit": "K",
        "display_unit": "°C",
        "conversion": "kelvin_to_celsius",
        "description": "Near-surface 2-metre air temperature (stored in Kelvin; displayed in Celsius).",
    },
    {
        "index": 1,
        "id": "tp",
        "name": "Daily Precipitation",
        "unit": "mm/day",
        "display_unit": "mm/day",
        "conversion": "identity",
        "description": "24-hour accumulated daily total precipitation.",
    },
    {
        "index": 2,
        "id": "u10",
        "name": "10m Zonal Wind (U)",
        "unit": "m/s",
        "display_unit": "m/s",
        "conversion": "identity",
        "description": "Eastward 10-metre surface wind component.",
    },
    {
        "index": 3,
        "id": "v10",
        "name": "10m Meridional Wind (V)",
        "unit": "m/s",
        "display_unit": "m/s",
        "conversion": "identity",
        "description": "Northward 10-metre surface wind component.",
    },
    {
        "index": 4,
        "id": "msl",
        "name": "Mean Sea-Level Pressure",
        "unit": "Pa",
        "display_unit": "hPa",
        "conversion": "pa_to_hpa",
        "description": "Surface pressure reduced to sea level (stored in Pa; displayed in hPa = Pa / 100).",
    },
    {
        "index": 5,
        "id": "tcwv",
        "name": "Total Column Water Vapour",
        "unit": "kg/m²",
        "display_unit": "kg/m²",
        "conversion": "identity",
        "description": "Vertically integrated atmospheric precipitable water.",
    },
)


@dataclass(frozen=True)
class RegionSpec:
    id: str
    name: str
    lat_min: float
    lat_max: float
    lon_min: float
    lon_max: float
    land_only: bool
    description: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "lat_min": self.lat_min,
            "lat_max": self.lat_max,
            "lon_min": self.lon_min,
            "lon_max": self.lon_max,
            "land_only": self.land_only,
            "description": self.description,
        }


# Single source of truth for regional bounding boxes shared with frontend via /api/meta
REGIONS: tuple[RegionSpec, ...] = (
    RegionSpec(
        id="all_india",
        name="All-India Domain",
        lat_min=LAT_MIN,
        lat_max=LAT_MAX,
        lon_min=LON_MIN,
        lon_max=LON_MAX,
        land_only=True,
        description="Indian subcontinent land cells inside the 32x36 domain (land-sea mask applied).",
    ),
    RegionSpec(
        id="core_monsoon_zone",
        name="Core Monsoon Zone",
        lat_min=18.0,
        lat_max=28.0,
        lon_min=73.0,
        lon_max=88.0,
        land_only=True,
        description="Central Indian monsoon trough belt (18-28N, 73-88E, land-sea mask applied).",
    ),
    RegionSpec(
        id="bay_of_bengal",
        name="Bay of Bengal",
        lat_min=8.0,
        lat_max=20.0,
        lon_min=82.0,
        lon_max=94.0,
        land_only=False,
        description="Warm Bay of Bengal oceanic source box matching the official perturbation domain.",
    ),
    RegionSpec(
        id="arabian_sea",
        name="Arabian Sea",
        lat_min=8.0,
        lat_max=20.0,
        lon_min=65.0,
        lon_max=75.0,
        land_only=False,
        description="Arabian Sea low-level jet inflow box matching the official wind-stall domain.",
    ),
)

REGION_MAP: dict[str, RegionSpec] = {r.id: r for r in REGIONS}


SCENARIOS: tuple[dict[str, Any], ...] = (
    {
        "id": "normal_baseline",
        "name": "Normal Baseline",
        "kind": "baseline",
        "region_id": None,
        "summary": "Unperturbed model rollout starting directly from observed historical conditions.",
        "perturbation_spec": "perturbation = None",
    },
    {
        "id": "warm_bay_of_bengal",
        "name": "Warm Bay of Bengal",
        "kind": "perturbation",
        "region_id": "bay_of_bengal",
        "summary": "Hypothetical thermal-moisture forcing over 8-20N, 82-94E on the latest input frame.",
        "perturbation_spec": "+3.0 K t2m and +15% tcwv inside 8-20N, 82-94E",
    },
    {
        "id": "arabian_sea_wind_reduction",
        "name": "Arabian Sea Wind Reduction",
        "kind": "perturbation",
        "region_id": "arabian_sea",
        "summary": "Hypothetical Somali/Arabian Sea low-level jet weakening over 8-20N, 65-75E.",
        "perturbation_spec": "-40% u10 and -40% v10 inside 8-20N, 65-75E",
    },
    {
        "id": "zero_perturbation",
        "name": "Zero Perturbation Verification",
        "kind": "verification",
        "region_id": None,
        "summary": "Explicit all-zero physical delta array verifying deterministic baseline consistency.",
        "perturbation_spec": "zeros(6, 32, 36)",
    },
)
