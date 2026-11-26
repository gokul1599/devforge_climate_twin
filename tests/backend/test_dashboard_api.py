"""Comprehensive tests for modular FastAPI backend, validation, scenarios, impacts, and failure modes."""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

from backend.app import BackendContainer, app, create_app
from backend.config import HEAVY_RAIN_THRESHOLD_MM, REPORTS_DIR
from backend.utils.grid import box_mask, load_land_sea_mask

client = TestClient(app)


def test_status_and_meta_endpoints() -> None:
    r_status = client.get("/api/status")
    assert r_status.status_code == 200
    st = r_status.json()
    assert st["ready"] is True
    assert st["model_loaded"] is True
    assert st["model_name"] == "MonsoonVerse-LocalResNet-v3"
    assert st["checkpoint_present"] is True
    assert st["static_fields_loaded"] is True
    assert st["device"] == "cpu"
    assert 1 <= st["cpu_threads"] <= 4

    r_meta = client.get("/api/meta")
    assert r_meta.status_code == 200
    meta = r_meta.json()
    assert meta["grid"]["nlat"] == 32
    assert meta["grid"]["nlon"] == 36
    assert meta["grid"]["lat"][0] == 6.5 and meta["grid"]["lat"][-1] == 37.5
    assert meta["grid"]["lon"][0] == 65.5 and meta["grid"]["lon"][-1] == 100.5
    assert [c["id"] for c in meta["channels"]] == ["t2m", "tp", "u10", "v10", "msl", "tcwv"]
    assert meta["horizons"]["options"] == [1, 4, 8, 10, 14]
    assert [r["id"] for r in meta["regions"]] == [
        "all_india",
        "core_monsoon_zone",
        "bay_of_bengal",
        "arabian_sea",
    ]
    assert [s["id"] for s in meta["scenarios"]] == [
        "normal_baseline",
        "warm_bay_of_bengal",
        "arabian_sea_wind_reduction",
        "zero_perturbation",
    ]


def test_presets_evaluation_and_repeated_predictor_reuse() -> None:
    r_presets = client.get("/api/presets")
    assert r_presets.status_code == 200
    presets = r_presets.json()["presets"]
    assert len(presets) >= 4
    first = presets[0]
    assert isinstance(first["source_date"], str) and len(first["source_date"]) == 10
    assert np.asarray(first["init_states"], dtype=np.float32).shape == (3, 6, 32, 36)
    doy_sc = first["doy_sincos"]
    assert len(doy_sc) == 2 and abs(doy_sc[0] ** 2 + doy_sc[1] ** 2 - 1.0) < 1e-4

    # Single-preset query and missing preset ID 404
    r_single = client.get("/api/presets", params={"preset_id": first["id"]})
    assert r_single.status_code == 200 and len(r_single.json()["presets"]) == 1
    assert client.get("/api/presets", params={"preset_id": "nonexistent_preset"}).status_code == 404

    r_eval = client.get("/api/evaluation")
    assert r_eval.status_code == 200
    ev = r_eval.json()
    assert ev["selected_model"] == "MonsoonVerse-LocalResNet-v3"
    assert {"v1", "v2", "v3"}.issubset(ev["models"].keys())
    assert abs(ev["v3_summary"]["estimated_model_pts_out_of_70"] - 64.932985) < 1e-3
    assert len(ev["known_limitations"]) >= 1

    # Repeated requests reuse the exact same predictor object and yield deterministic outputs
    pred_id_before = id(app.state.container.model_service.predictor)
    payload = {"init_states": first["init_states"], "doy_sincos": doy_sc, "steps": 4, "perturbation": None}
    r1 = client.post("/simulate", json=payload)
    r2 = client.post("/simulate", json=payload)
    assert r1.status_code == 200 and r2.status_code == 200
    assert id(app.state.container.model_service.predictor) == pred_id_before
    assert np.allclose(r1.json()["rollout"], r2.json()["rollout"], atol=0.0, rtol=0.0)


def test_scenarios_and_regional_impacts() -> None:
    preset = client.get("/api/presets").json()["presets"][0]
    init_states = np.asarray(preset["init_states"], dtype=np.float32)
    last = init_states[-1]
    doy_sc = preset["doy_sincos"]

    # Normal baseline -> None
    r_norm = client.post("/api/perturbation", json={"scenario_id": "normal_baseline", "init_states": preset["init_states"]})
    assert r_norm.status_code == 200 and r_norm.json()["perturbation"] is None

    # Zero perturbation -> all zeros
    r_zero_p = client.post("/api/perturbation", json={"scenario_id": "zero_perturbation", "init_states": preset["init_states"]})
    assert r_zero_p.status_code == 200
    zero_arr = np.asarray(r_zero_p.json()["perturbation"], dtype=np.float32)
    assert zero_arr.shape == (6, 32, 36) and np.all(zero_arr == 0.0)

    # Warm Bay of Bengal -> +3 K t2m & +15% tcwv inside (8-20N, 82-94E)
    r_bob = client.post("/api/perturbation", json={"scenario_id": "warm_bay_of_bengal", "init_states": preset["init_states"]})
    assert r_bob.status_code == 200
    bob_arr = np.asarray(r_bob.json()["perturbation"], dtype=np.float32)
    bob_mask = box_mask(8.0, 20.0, 82.0, 94.0)
    assert np.allclose(bob_arr[0, bob_mask], 3.0)
    assert np.allclose(bob_arr[5, bob_mask], 0.15 * last[5, bob_mask], rtol=1e-5, atol=1e-5)
    assert np.all(bob_arr[0, ~bob_mask] == 0.0)

    # Arabian Sea Wind Reduction -> -40% u10 & v10 inside (8-20N, 65-75E)
    r_arab = client.post("/api/perturbation", json={"scenario_id": "arabian_sea_wind_reduction", "init_states": preset["init_states"]})
    assert r_arab.status_code == 200
    arab_arr = np.asarray(r_arab.json()["perturbation"], dtype=np.float32)
    arab_mask = box_mask(8.0, 20.0, 65.0, 75.0)
    assert np.allclose(arab_arr[2, arab_mask], -0.40 * last[2, arab_mask], rtol=1e-5, atol=1e-5)
    assert np.allclose(arab_arr[3, arab_mask], -0.40 * last[3, arab_mask], rtol=1e-5, atol=1e-5)
    assert np.all(arab_arr[2, ~arab_mask] == 0.0)

    # Unknown scenario rejected
    assert client.post("/api/perturbation", json={"scenario_id": "bad_id", "init_states": preset["init_states"]}).status_code == 422

    # Simulate baseline and Warm Bay of Bengal, then verify exact ImpactService numbers
    base_rollout = client.post("/simulate", json={"init_states": preset["init_states"], "doy_sincos": doy_sc, "steps": 4, "perturbation": None}).json()["rollout"]
    shk_rollout = client.post("/simulate", json={"init_states": preset["init_states"], "doy_sincos": doy_sc, "steps": 4, "perturbation": bob_arr.tolist()}).json()["rollout"]

    r_imp = client.post("/api/impacts", json={"rollout": shk_rollout, "baseline_rollout": base_rollout})
    assert r_imp.status_code == 200
    imp = r_imp.json()
    assert imp["steps"] == 4
    lsm = load_land_sea_mask()
    assert imp["regions"]["all_india"]["cell_count"] == int((lsm >= 0.5).sum())

    # Check Day 1 Bay of Bengal math against direct numpy computation
    shk_np = np.asarray(shk_rollout, dtype=np.float32)
    base_np = np.asarray(base_rollout, dtype=np.float32)
    bob_day1 = imp["regions"]["bay_of_bengal"]["daily"][0]
    expected_tp = float(shk_np[0, 1][bob_mask].mean())
    expected_base_tp = float(base_np[0, 1][bob_mask].mean())
    expected_heavy = int((shk_np[0, 1][bob_mask] > HEAVY_RAIN_THRESHOLD_MM).sum())
    assert abs(bob_day1["mean_tp"] - expected_tp) < 1e-3
    assert bob_day1["heavy_rain_cells"] == expected_heavy
    assert abs(bob_day1["diff_vs_baseline"]["mean_tp"] - (expected_tp - expected_base_tp)) < 1e-2


def test_validation_and_failure_modes(tmp_path: Path) -> None:
    preset = client.get("/api/presets").json()["presets"][0]
    good_init = np.asarray(preset["init_states"], dtype=np.float32)
    good_doy = preset["doy_sincos"]

    # Non-finite input and malformed/invalid shapes
    bad_init_list = good_init.tolist()
    bad_init_list[1][2][3][4] = float("nan")
    import json as _json
    raw_nan_payload = _json.dumps({"init_states": bad_init_list, "doy_sincos": good_doy, "steps": 4}, allow_nan=True)
    assert client.post("/simulate", content=raw_nan_payload, headers={"Content-Type": "application/json"}).status_code == 422
    assert client.post("/simulate", json={"init_states": good_init[:2].tolist(), "doy_sincos": good_doy, "steps": 4}).status_code == 422
    assert client.post("/simulate", json={"init_states": good_init.tolist(), "doy_sincos": [1.0], "steps": 4}).status_code == 422
    assert client.post("/simulate", json={"init_states": good_init.tolist(), "doy_sincos": good_doy, "steps": 0}).status_code == 422
    assert client.post("/simulate", json={"init_states": good_init.tolist(), "doy_sincos": good_doy, "steps": 4, "perturbation": np.zeros((5, 32, 36)).tolist()}).status_code == 422
    assert client.post("/simulate", json={"init_states": good_init.tolist(), "doy_sincos": [math.sin(0.5), math.cos(0.5)], "steps": 4, "perturbation": np.full((6, 32, 36), -1000.0).tolist()}).status_code == 422
    assert client.post("/api/impacts", json={"rollout": good_init[None].tolist()}).status_code == 422

    # Missing model artifacts -> /health 503, /simulate 503, /api/status not_ready
    broken_container = BackendContainer(
        artifacts_dir=tmp_path / "missing_artifacts",
        reports_dir=REPORTS_DIR,
        presets_json_path=tmp_path / "missing.json",
        presets_npz_path=tmp_path / "missing.npz",
    )
    broken_client = TestClient(create_app(broken_container))
    assert broken_client.post("/health").status_code == 503
    assert broken_client.post("/simulate", json={"init_states": good_init.tolist(), "doy_sincos": good_doy, "steps": 4}).status_code == 503
    st = broken_client.get("/api/status").json()
    assert st["ready"] is False and st["model_loaded"] is False
    r_missing_presets = broken_client.get("/api/presets")
    assert r_missing_presets.status_code == 503 and "missing" in r_missing_presets.json()["detail"].lower()
