"""Singleton-style model lifecycle and deterministic CPU inference service."""
from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Sequence

import numpy as np
import torch

from backend.config import ARTIFACTS_DIR, EXPECTED_MODEL_NAME, NUM_THREADS
from backend.utils.grid import ApiValidationError, validate_physical_states
from ml.inference import MonsoonPredictor


class ModelService:
    """Loads MonsoonVerse-LocalResNet-v3 once at startup and reuses it across requests."""

    def __init__(self, artifacts_dir: str | Path = ARTIFACTS_DIR) -> None:
        self.artifacts_dir = Path(artifacts_dir)
        self.predictor: MonsoonPredictor | None = None
        self.startup_error: str | None = None
        self.loaded_at_epoch: float | None = None
        self._lock = threading.Lock()
        self.load()

    def load(self) -> None:
        """Load trained weights, normalization stats, and static fields once."""
        cap = min(4, max(1, NUM_THREADS))
        torch.set_num_threads(cap)
        try:
            self.predictor = MonsoonPredictor(self.artifacts_dir)
            self.startup_error = None
            self.loaded_at_epoch = time.time()
        except Exception as exc:  # pragma: no cover - defensive startup guard
            self.predictor = None
            self.startup_error = f"{type(exc).__name__}: {exc}"
            self.loaded_at_epoch = None

    @property
    def is_ready(self) -> bool:
        return self.predictor is not None

    @property
    def model_name(self) -> str:
        if self.predictor is not None:
            return str(self.predictor.model_name)
        return EXPECTED_MODEL_NAME

    def status_dict(self) -> dict[str, object]:
        ckpt_file = self.artifacts_dir / "model.pt"
        norm_file = self.artifacts_dir / "norm_stats.json"
        static_file = self.artifacts_dir / "static_fields.npz"
        return {
            "ready": self.is_ready,
            "status": "ready" if self.is_ready else "not_ready",
            "model_loaded": self.is_ready,
            "model_name": self.model_name,
            "checkpoint_present": ckpt_file.is_file(),
            "checkpoint_bytes": ckpt_file.stat().st_size if ckpt_file.is_file() else 0,
            "norm_stats_loaded": norm_file.is_file() and self.is_ready,
            "static_fields_loaded": static_file.is_file() and self.is_ready,
            "device": "cpu",
            "cpu_threads": int(torch.get_num_threads()),
            "startup_error": self.startup_error,
        }

    def simulate(
        self,
        init_states: np.ndarray,
        doy_sincos: Sequence[float],
        steps: int,
        perturbation: np.ndarray | None = None,
    ) -> tuple[np.ndarray, float]:
        """Run thread-safe CPU autoregressive rollout and validate physical output."""
        if self.predictor is None:
            raise ApiValidationError(
                self.startup_error or "Model predictor is not initialized",
                status_code=503,
            )

        t0 = time.perf_counter()
        with self._lock:
            rollout = self.predictor.predict_rollout(init_states, doy_sincos, steps, perturbation)
        inference_ms = (time.perf_counter() - t0) * 1000.0
        validate_physical_states(rollout, "rollout", status_code=500)
        return np.asarray(rollout, dtype=np.float32), round(float(inference_ms), 3)
