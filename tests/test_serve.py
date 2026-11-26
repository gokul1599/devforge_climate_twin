"""Official contract & validation tests for root serve.py."""
from __future__ import annotations

import base64
import math

import numpy as np
import pytest
from fastapi.testclient import TestClient

from monsoon_r1 import contract as C, scoring as S
from serve import PREDICTOR, app

client = TestClient(app)


def _sample_init(seed: int = 7) -> np.ndarray:
    rng = np.random.default_rng(seed)
    base = np.array([298.0, 5.5, 3.0, 1.5, 100750.0, 40.0], dtype=np.float32)[:, None, None]
    scale = np.array([2.5, 3.5, 2.0, 1.5, 220.0, 6.0], dtype=np.float32)[None, :, None, None]
    arr = (base + rng.normal(0.0, 1.0, (3, 6, 32, 36)).astype(np.float32) * scale).astype(np.float32)
    arr[:, 1] = np.abs(arr[:, 1])
    arr[:, 5] = np.maximum(arr[:, 5], 1.0)
    return arr


def _b64(arr: np.ndarray) -> dict:
    a = np.ascontiguousarray(arr, dtype="<f4")
    return {"b64": base64.b64encode(a.tobytes()).decode("ascii"), "shape": list(a.shape)}


def test_health_ready_v3() -> None:
    assert PREDICTOR is not None
    resp = client.post("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ready", "model_name": "MonsoonVerse-LocalResNet-v3"}


@pytest.mark.parametrize("steps", [1, 4, 8, 10, 14])
def test_simulate_lists_and_horizons(steps: int) -> None:
    init = _sample_init()
    resp = client.post(
        "/simulate",
        json={
            "init_states": init.tolist(),
            "doy_sincos": C.doy_sincos(196),
            "steps": steps,
            "perturbation": None,
        },
    )
    assert resp.status_code == 200
    js = resp.json()
    assert isinstance(js["inference_ms"], float)
    out = np.asarray(js["rollout"], dtype=np.float32)
    assert S.validity(out, steps) == []


def test_simulate_b64_shocks_and_zero_consistency() -> None:
    init = _sample_init(seed=19)
    doy = C.doy_sincos(196)
    r_null = client.post(
        "/simulate",
        json={"init_states": init.tolist(), "doy_sincos": doy, "steps": 10, "perturbation": None},
    )
    assert r_null.status_code == 200
    base = np.asarray(r_null.json()["rollout"], dtype=np.float32)

    zeros = np.zeros((6, 32, 36), dtype=np.float32)
    r_zero = client.post(
        "/simulate",
        json={"init_states": _b64(init), "doy_sincos": doy, "steps": 10, "perturbation": _b64(zeros)},
    )
    assert r_zero.status_code == 200
    assert S.null_consistent(base, np.asarray(r_zero.json()["rollout"], dtype=np.float32), S.STD_DEFAULT)

    for sname, box in (("warm_ocean", C.BOX_BAY_OF_BENGAL), ("monsoon_stall", C.BOX_ARABIAN_SEA)):
        pert = S.make_shock(sname, init[-1], S.STD_DEFAULT)
        r_shk = client.post(
            "/simulate",
            json={"init_states": init.tolist(), "doy_sincos": doy, "steps": 10, "perturbation": pert.tolist()},
        )
        assert r_shk.status_code == 200
        shk_out = np.asarray(r_shk.json()["rollout"], dtype=np.float32)
        assert S.validity(shk_out, 10) == []
        chk = S.causality_checks(base, shk_out, box, S.STD_DEFAULT)
        assert chk["finite"] and chk["nonzero"] and chk["localized"] and chk["no_teleport"] and chk["stable"]


def test_simulate_rejects_invalid_payloads_with_422_and_400() -> None:
    init = _sample_init()
    doy = [math.sin(1.0), math.cos(1.0)]

    assert client.post("/simulate", content="{bad", headers={"Content-Type": "application/json"}).status_code == 400
    assert client.post("/simulate", json={"init_states": init.tolist(), "doy_sincos": doy, "steps": 15}).status_code == 422
    assert client.post("/simulate", json={"init_states": init.tolist(), "doy_sincos": doy, "steps": True}).status_code == 422
    assert client.post("/simulate", json={"init_states": init[:2].tolist(), "doy_sincos": doy, "steps": 10}).status_code == 422
    assert client.post("/simulate", json={"init_states": init.tolist(), "doy_sincos": [0.0, 0.0], "steps": 10}).status_code == 422

    bad_t2m = init.copy()
    bad_t2m[0, 0, 0, 0] = 150.0
    assert client.post("/simulate", json={"init_states": bad_t2m.tolist(), "doy_sincos": doy, "steps": 10}).status_code == 422
