# MonsoonVerse — Multiverse of Monsoon

**India's AI-Powered Climate Digital Twin** (`Track 2: Multiverse of Monsoon`, Yugaantar DevForge)

MonsoonVerse learns daily spatiotemporal atmospheric dynamics over India (`6.5°N–37.5°N`, `65.5°E–100.5°E`, `32 × 36` `1°` grid) and delivers deterministic autoregressive rollouts in physical units alongside an interactive React/Vite/TypeScript scientific climate dashboard built from scratch.

---

## Architecture Overview

| Layer | Location | Summary |
|---|---|---|
| **ML Core** | `ml/`, `data_pipeline/`, `evaluation/`, `artifacts/`, `reports/` | Verified **`MonsoonVerse-LocalResNet-v3`** (`hidden_dim=64`, `dilations=[1,2,2,1]`, `313,030` params, plain Git binary `artifacts/model.pt`), train-only `norm_stats.json`, `static_fields.npz`. |
| **Backend API** | `backend/` + root `serve.py` | Modular FastAPI application with single startup `MonsoonPredictor` load (`<= 4` CPU threads), strict payload validation, `ScenarioService`, `ImpactService`, `ForecastService`, and local dashboard CORS. |
| **Frontend UI** | `frontend/` | React 19 + Vite + TypeScript dashboard built from scratch with north-up `32 × 36` HTML5 Canvas heatmaps, coastline contours from `static_fields.npz`, hover cell inspector, and 5 analytical pages. |
| **Round 1 Brief** | `brief.pdf` | Preserved 2-page PDF technical brief. |

---

## Setup & Installation

### 1. Python Backend Environment
```bash
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python --index-url https://download.pytorch.org/whl/cpu torch
uv pip install --python .venv/bin/python -r requirements.txt
```

Optional (for official validator & scanner):
```bash
uv pip install --python .venv/bin/python /path/to/monsoon_r1_kit-1.0.0-py3-none-any.whl
```

### 2. Frontend Dependencies
```bash
cd frontend
npm install
```

---

## Running the Complete Application

### Terminal 1 — FastAPI Backend (`http://localhost:8000`)
```bash
.venv/bin/python serve.py --port 8000
```
- Runs independently without the frontend for official Round 1 judging (`0.0.0.0:8000`).
- Loads `artifacts/model.pt`, `artifacts/norm_stats.json`, `artifacts/static_fields.npz`, and offline presets once at startup.

### Terminal 2 — React / Vite Frontend (`http://localhost:5173`)
```bash
cd frontend
npm run dev
```
Open **`http://localhost:5173`**.

---

## Environment Variables & Historical Preset Configuration

| Variable | Default | Purpose |
|---|---|---|
| `MONSOONVERSE_NUM_THREADS` | `4` | Caps PyTorch/BLAS CPU threads (`<= 4` enforced in `ModelService`). |
| `MONSOONVERSE_ARTIFACTS_DIR` | `./artifacts` | Directory containing `model.pt`, `norm_stats.json`, `static_fields.npz`, and preset assets. |
| `MONSOONVERSE_REPORTS_DIR` | `./reports` | Directory containing verified offline evaluation JSON reports. |
| `MONSOONVERSE_DATASET_PATH` | *(unset)* | Optional path to external `india_climate_train.nc` (kept outside Git). When unset, `GET /api/presets` serves 4 real verified historical 3-day windows bundled in `artifacts/historical_presets.npz` + `artifacts/historical_presets.json`. |
| `MONSOONVERSE_CORS_ORIGINS` | `localhost:5173, 127.0.0.1:5173, localhost:4173, 127.0.0.1:4173` | Additional comma-separated allowed browser origins. |
| `VITE_API_BASE_URL` | `http://localhost:8000` | Frontend API client base URL (`frontend/.env` or build env). |

---

## API Endpoints

### Official Round 1 Endpoints
- **`POST /health`** -> `200 {"status": "ready", "model_name": "MonsoonVerse-LocalResNet-v3"}` (`503` if model artifacts failed to load).
- **`POST /simulate`** ->
  - **Request:** `{"init_states": [3,6,32,36], "doy_sincos": [sin, cos], "steps": 1..14, "perturbation": null | [6,32,36]}` (nested JSON lists or `{"b64", "shape"}`, physical units: `t2m` K, `tp` mm/day, `u10`/`v10` m/s, `msl` Pa, `tcwv` kg/m²).
  - **Response:** `{"rollout": [steps,6,32,36], "inference_ms": float}` in physical units (`HTTP 422` on invalid shapes, non-finite numbers, or out-of-range states; `HTTP 400` on malformed JSON/base64).

### Dashboard API Endpoints
- **`GET /api/status`**: Model load status, model name, checkpoint status/bytes, static fields & norm stats readiness, CPU device, and thread count.
- **`GET /api/meta`**: Model metadata, `32 × 36` lat/lon coordinates (`6.5°–37.5°N`, `65.5°–100.5°E`), land mask, 6 channels & unit conversions (`K → °C`, `Pa → hPa`), horizons (`[1, 4, 8, 10, 14]`), shared 4 regions, and 4 scenario specs.
- **`GET /api/presets`**: Verified historical 3-day initial conditions (`2020-07-15`, `2020-06-15`, `2021-07-15`, `2021-10-05`) with `source_date` and `doy_sincos`. Returns `HTTP 503` if unavailable (never fabricated).
- **`GET /api/evaluation`**: Offline `v1` / `v2` / `v3` comparison (`reports/final_model_comparison.json`, `reports/validation_results_v3.json`), RMSE, CSI, spatial variance, causality, latency, and disclosed limitations.
- **`POST /api/perturbation`**: Dynamically constructs `[6, 32, 36]` physical perturbations from `init_states[-1]` (`normal_baseline`, `warm_bay_of_bengal`, `arabian_sea_wind_reduction`, `zero_perturbation`).
- **`POST /api/impacts`**: Computes regional cell counts (`land_sea_mask >= 0.5` for land regions), mean rainfall, mean temperature, heavy-rain cells (`tp > 10 mm/day`), mean wind speed, and `diff_vs_baseline`.

---

## Frontend Pages

1. **Overview:** Branding, model readiness/threads, preset/horizon/variable/scenario/region controls, live India `32 × 36` Canvas map with hover cell inspection, KPI summary cards, and runtime readout.
2. **Forecast Explorer:** Horizons `1, 4, 8, 10, 14` days, day-by-day stepper, all 6 atmospheric channels, colorbars, min/mean/max grid stats, and SVG regional trajectories.
3. **Scenario Lab:** Side-by-side Baseline, Scenario, and Difference (`scenario - baseline`) heatmaps computed from two live `/simulate` calls across all 4 scenarios (`max |Δ|` zero-perturbation verification + regional deltas).
4. **Impact Explorer:** All 4 synchronized regions (`All-India Domain` 736 cells, `Core Monsoon Zone` 142 cells, `Bay of Bengal` 144 cells, `Arabian Sea` 120 cells), land-sea masking, boundary overlay, and day-by-day impact table.
5. **Scientific Validation:** Offline `2020–2021` (52-window) benchmark comparison of `v1` / `v2` / `v3` (`64.93/70` model-only score), per-channel RMSE, Day-8 spatial variance ratio, and disclosed `monsoon_stall` limitation.

---

## Running Tests & Official Validators

```bash
# 1. Python ML, official contract, and dashboard backend tests
.venv/bin/pytest -v tests/

# 2. Frontend unit tests, TypeScript check, and production build
cd frontend && npm test && npx tsc -b && npm run build && cd ..

# 3. Official schema validator (with serve.py running on port 8000)
.venv/bin/python -m monsoon_r1.schema_validator http://localhost:8000

# 4. Official static repository scanner
.venv/bin/python -c "from monsoon_r1.repo_scan import scan; import json; print(json.dumps(scan('.'), indent=2))"
```

---

## Selected Model & Disclosed Limitations (`2020–2021`, 52 Windows)

| Model Variant | Overall (`/70`) | RMSE Skill (`/30`) | Heavy-Rain CSI (`/15`) | Anti-Blur (`/10`) | Causality (`/15`) | CPU Mean / Max (`ms`) |
|---|---|---|---|---|---|---|
| `v1` (`hd=48, 3 blk, 6-step`) | 50.26 | 24.56 | 2.72 | 10.00 | 12.98 | 33.08 / 34.32 |
| `v2` (`hd=48, d=[1,2,1,1]`) | 60.14 | 22.16 | 14.99 | 10.00 | 12.98 | 41.17 / 43.65 |
| **`v3` (`hd=64, d=[1,2,2,1]`, Selected)** | **64.93** | **27.24** | **15.00** | **10.00** | **12.69** | **53.13 / 77.85** |

- **Known Limitation:** Offline historical validation is distinct from live inference and hidden judge evaluation. Under the strict Day 4–8 outward propagation cutoff (`late > 0.02 * peak`), `warm_ocean` passes in `76.9%` of windows while `monsoon_stall` passes localization (`99.4%`), stability (`100%`), and nonzero response (`100%`) but records `0%` on the formal outward-propagation rate cutoff.
- **Dataset Attribution:** Modified Copernicus Climate Change Service information (ERA5), accessed through Google WeatherBench 2 (CC BY 4.0). Raw `india_climate_train.nc` is excluded from Git.
