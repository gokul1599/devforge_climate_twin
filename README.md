# MonsoonVerse — Multiverse of Monsoon

**India's AI-Powered Climate Digital Twin** (Yugaantar DevForge — Track 2)

MonsoonVerse is an interactive climate forecasting and counterfactual scenario simulation platform for the Indian subcontinent (`6.5°N–37.5°N`, `65.5°E–100.5°E` on a `32 × 36`, `1°` grid). It learns spatiotemporal atmospheric dynamics from historical daily ERA5 climate data (`2005–2021`) and runs autoregressive multi-day forecasts in physical units under baseline and localized perturbation scenarios (e.g., Bay of Bengal warming and Arabian Sea monsoon wind stalls).

---

## Project Architecture & Development Roadmap

This is the **main repository** for the complete MonsoonVerse platform, organized into three core components:

1. **ML Component (`data_pipeline/`, `ml/`, `evaluation/`, `artifacts/`, `reports/`) — COMPLETED & VERIFIED**
   - Trained, benchmarked, and selected **`MonsoonVerse-LocalResNet-v3`** (`artifacts/model.pt`).
   - Full chronological split, train-only normalization, multi-step autoregressive rollout, and counterfactual perturbation validation are in place.
2. **Backend (`serve.py`, API & impact diagnostics) — PLANNED (Fresh Independent Implementation)**
   - Will wrap `ml.inference.MonsoonPredictor` behind the Round 1 FastAPI contract (`POST /health`, `POST /simulate`) plus dashboard/impact helper routes, following [`ML_INTERFACE.md`](ML_INTERFACE.md).
3. **Frontend (Interactive Climate Dashboard) — PLANNED (Fresh Independent Implementation)**
   - Will provide offline-capable Indian grid maps, Day `1–10` forecast playback, scenario comparison (`Perturbed - Normal`), time-series charts, and clearly labeled simulation-derived regional indicators.

```text
  [External Dataset: india_climate_train.nc (kept outside Git repo)]
         │
         ▼
  data_pipeline/ ──► chronological split (2005-2019 train, 2020-2021 val)
         │           + train-only normalization (artifacts/norm_stats.json)
         ▼
  ml/ ─────────────► MonsoonResNet-v3 training (1-step + 8-step rollout)
         │           ──► artifacts/model.pt + ml/inference.py (MonsoonPredictor)
         ▼
  [ML_INTERFACE.md] ──► Future Backend (FastAPI /health & /simulate) ──► Future Frontend Dashboard
```

---

## Selected ML Model: `MonsoonVerse-LocalResNet-v3`

- **Architecture:** Strictly local 2D Residual ConvNet (`313,030` parameters, `1.23 MB` checkpoint) with `hidden_dim=64`, `4` residual blocks (`dilations=[1, 2, 2, 1]`), `replicate` boundary padding, and zero spatial normalization/global pooling so localized shocks stay `>= 60%` concentrated near the perturbed box on Day 1 while advecting regionally over Days `2–10`.
- **Inputs (`24` channels × `32 × 36`):** `3`-day normalized history (`18` ch) + `land_sea_mask` & `orography_m` (`2` ch) + rotating `doy_sincos` (`2` ch) + normalized lat/lon grid (`2` ch).
- **Outputs (`6` dynamic channels in physical units):** `t2m` (`K`), `tp` (`mm/day`), `u10` (`m/s`), `v10` (`m/s`), `msl` (`Pa`), `tcwv` (`kg/m²`).

### Verified Validation Summary (`2020–2021`, 52 Windows, Stride 14d)

Evaluated identically across all three model generations using `monsoon_r1.scoring` (see [`reports/final_model_comparison.md`](reports/final_model_comparison.md)):

| Model Variant | Overall (`/70`) | RMSE Skill (`/30`) | Heavy-Rain CSI (`/15`) | Anti-Blur (`/10`) | Causality (`/15`) | CPU Mean / Max (`ms`) |
|---|---|---|---|---|---|---|
| `v1` (`hd=48, 3 blk, 6-step`) | 50.26 | 24.56 | 2.72 | 10.00 | 12.98 | 33.08 / 34.32 |
| `v2` (`hd=48, d=[1,2,1,1]`) | 60.14 | 22.16 | 14.99 | 10.00 | 12.98 | 41.17 / 43.65 |
| **`v3` (`hd=64, d=[1,2,2,1]`, Selected)** | **64.93** | **27.24** | **15.00** | **10.00** | **12.69** | **53.13 / 77.85** |

**Key v3 Metrics & Limitations:**
- Beats **Day-4 persistence on all 6 channels** (`+17.2%` to `+32.3%` RMSE reduction) and **beats climatology** on Day 4 (6/6 channels) and Day 8 (5/6 channels).
- **Heavy-Rain CSI (`tp > 10 mm/day`):** Day 1 `0.5339`, Day 4 `0.3754`, Day 8 `0.2685` (beats persistence and climatology at every lead).
- **Day-8 Spatial Variance Ratio:** `t2m 1.007`, `tp 0.829`, `u10 0.835`, `v10 0.833`, `msl 0.918`, `tcwv 0.894` (all inside `[0.40, 2.50]`).
- **Perturbation Behavior:** `100%` zero-shock consistency, `100%` numerical stability (`<= 5 std`), `100%` Day-1 localization, `77%` outward propagation for `warm_ocean`, and `0%` formal Day 4–8 threshold propagation for `monsoon_stall` (locally confined response).

---

## Setup & Running ML Inference

### 1. Install Dependencies
```bash
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python --index-url https://download.pytorch.org/whl/cpu torch
uv pip install --python .venv/bin/python -r requirements.txt
```

### 2. Run Autoregressive Inference in Python
```python
import numpy as np
from ml.inference import MonsoonPredictor

predictor = MonsoonPredictor("artifacts")
# init_states: float32 [3, 6, 32, 36] in physical units (K, mm/day, m/s, m/s, Pa, kg/m2)
# doy_sincos: [sin(2*pi*doy/365), cos(2*pi*doy/365)] for init_states[-1]
rollout = predictor.predict_rollout(
    init_states=init_states,
    doy_sincos=doy_sincos,
    steps=10,
    perturbation=None,  # or physical delta [6, 32, 36] applied to init_states[-1]
)
# rollout.shape == (10, 6, 32, 36) in physical units
```

### 3. Run ML Tests
```bash
.venv/bin/pytest -v tests/
```

---

## Future Backend Integration Contract

When implementing the fresh backend in this repository, integrate `ml/inference.py` strictly according to [`ML_INTERFACE.md`](ML_INTERFACE.md):
- Load `MonsoonPredictor("artifacts")` once at startup.
- Keep `init_states`, `perturbation`, and `rollout` in raw physical units on the API wire.
- Do not import `data_pipeline/` or `ml/train.py` from inference-serving modules.
