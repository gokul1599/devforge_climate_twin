# MonsoonVerse — Multiverse of Monsoon

**India's AI-Powered Climate Digital Twin** (`Track 2: Multiverse of Monsoon`, Yugaantar DevForge Round 1)

MonsoonVerse learns daily spatiotemporal atmospheric dynamics over India (`6.5°N–37.5°N`, `65.5°E–100.5°E`, `32 × 36` `1°` grid) and runs deterministic autoregressive rollouts in physical units under baseline and localized perturbation scenarios.

---

## Current Repository Status (Round 1 Submission Ready)

1. **ML Component (`ml/`, `data_pipeline/`, `evaluation/`, `artifacts/`, `reports/`) — IMPLEMENTED & VERIFIED**
   - Selected model: **`MonsoonVerse-LocalResNet-v3`** (`artifacts/model.pt`, `1,259,295` bytes, plain Git binary — no Git LFS).
2. **Backend API (`serve.py`) — IMPLEMENTED & VALIDATED**
   - Root-level FastAPI + uvicorn server implementing the exact official Round 1 contract (`POST /health` and `POST /simulate`), loading `MonsoonPredictor("artifacts")` once at startup on CPU (`<= 4` threads).
3. **Technical Brief (`brief.pdf`) — INCLUDED**
   - Exact 2-page PDF technical brief at [`brief.pdf`](brief.pdf).
4. **Frontend Dashboard — PLANNED (Fresh Independent Implementation)**
   - Not yet built in this repository; planned separately after Round 1 backend & ML lock-in.

---

## Setup & Installation

```bash
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python --index-url https://download.pytorch.org/whl/cpu torch
uv pip install --python .venv/bin/python -r requirements.txt
```

To run the official validator and scanner (`monsoon_r1`), install `monsoon-r1-kit` from the official release wheel or source kit:
```bash
uv pip install --python .venv/bin/python /path/to/monsoon_r1_kit-1.0.0-py3-none-any.whl
```

---

## Running the Backend & Official Validation

### 1. Start the Round 1 Server
```bash
.venv/bin/python serve.py --port 8000
```
The server binds `0.0.0.0:8000` and loads:
- [`artifacts/model.pt`](artifacts/model.pt) (`MonsoonVerse-LocalResNet-v3`, `313,030` parameters)
- [`artifacts/norm_stats.json`](artifacts/norm_stats.json) (train-only `2005–2019` normalization stats)
- [`artifacts/static_fields.npz`](artifacts/static_fields.npz) (`[2, 32, 36]` `land_sea_mask`, `orography_m`)

### 2. Run the Official Schema Validator (e.g. on 4 CPU cores)
In one terminal start `taskset -c 0-3 .venv/bin/python serve.py --port 8000`, and in another terminal run:
```bash
.venv/bin/python -m monsoon_r1.schema_validator http://localhost:8000
```
Verified output (`taskset -c 0-3`): `health: OK`, all 6 `/simulate` checks (`JSON lists` & `base64` across `no perturbation`, `warm_ocean`, `zeros`) `OK` in `0.12s – 0.16s`.

### 3. Run Automated Tests & Official Repo Scanner
```bash
.venv/bin/pytest -v tests/
.venv/bin/python -c "from monsoon_r1.repo_scan import scan; import json; print(json.dumps(scan('.'), indent=2))"
```
Verified: `18 passed` (`tests/test_ml_inference.py` + `tests/test_serve.py`) and `repo_scan` = `14.0 / 15.0` (`8.0/8.0` anti-cheat, `0` flags; `frontend_present: false` because frontend is planned separately).

---

## Official API Endpoints (`serve.py`)

- **`POST /health`** -> `200 {"status": "ready", "model_name": "MonsoonVerse-LocalResNet-v3"}` (returns `503` if model failed to load).
- **`POST /simulate`** ->
  - **Request JSON:** `{"init_states": [3, 6, 32, 36], "doy_sincos": [sin, cos], "steps": int (1..14), "perturbation": null | [6, 32, 36]}` (nested JSON lists or `{"b64", "shape"}`, physical units: `t2m` K, `tp` mm/day, `u10`/`v10` m/s, `msl` Pa, `tcwv` kg/m²).
  - **Response JSON:** `{"rollout": [steps, 6, 32, 36], "inference_ms": float}` in physical units (`tp >= 0`, `t2m` in `[233.15, 333.15]` K, all finite).
  - Returns `HTTP 422` on malformed input shapes, out-of-range steps, or non-physical input values.

See [`ML_INTERFACE.md`](ML_INTERFACE.md) for the full `MonsoonPredictor` contract and [`brief.pdf`](brief.pdf) for the two-page technical brief.

---

## Selected Model & Validation Summary (`2020–2021`, 52 Windows)

| Model Variant | Overall (`/70`) | RMSE Skill (`/30`) | Heavy-Rain CSI (`/15`) | Anti-Blur (`/10`) | Causality (`/15`) | CPU Mean / Max (`ms`) |
|---|---|---|---|---|---|---|
| `v1` (`hd=48, 3 blk, 6-step`) | 50.26 | 24.56 | 2.72 | 10.00 | 12.98 | 33.08 / 34.32 |
| `v2` (`hd=48, d=[1,2,1,1]`) | 60.14 | 22.16 | 14.99 | 10.00 | 12.98 | 41.17 / 43.65 |
| **`v3` (`hd=64, d=[1,2,2,1]`, Selected)** | **64.93** | **27.24** | **15.00** | **10.00** | **12.69** | **53.13 / 77.85** |

- **Known Limitation:** `warm_ocean` passes Day-1 localization (`98.7%`) and Day 4–8 outward propagation (`77%`); `monsoon_stall` passes Day-1 localization (`99.4%`), stability (`100%`), and nonzero response (`100%`), but scores `0%` on the formal Day 4–8 outward propagation cutoff (`late > 0.02 * peak`).
- **Dataset Attribution:** Modified Copernicus Climate Change Service information (ERA5), accessed through Google WeatherBench 2. ERA5 licensed under CC BY 4.0. Keep raw `india_climate_train.nc` outside the Git repository (`MONSOONVERSE_DATASET_PATH=/path/to/india_climate_train.nc` if retraining/evaluating).
