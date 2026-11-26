"""Single FastAPI application factory and shared backend service container."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.api.routes import api_router
from backend.config import (
    ARTIFACTS_DIR,
    PRESETS_JSON_PATH,
    PRESETS_NPZ_PATH,
    REPORTS_DIR,
    STATIC_FIELDS_PATH,
    get_cors_origins,
)
from backend.services.forecast_service import ForecastService
from backend.services.impact_service import ImpactService
from backend.services.model_service import ModelService
from backend.services.scenario_service import ScenarioService
from backend.utils.grid import ApiValidationError


class BackendContainer:
    """Holds singleton service instances shared across all HTTP requests."""

    def __init__(
        self,
        *,
        artifacts_dir: Path = ARTIFACTS_DIR,
        reports_dir: Path = REPORTS_DIR,
        presets_json_path: Path | None = None,
        presets_npz_path: Path | None = None,
        dataset_path: str | Path | None = None,
    ) -> None:
        adir = Path(artifacts_dir)
        static_path = adir / "static_fields.npz" if artifacts_dir != ARTIFACTS_DIR else STATIC_FIELDS_PATH
        p_json = Path(presets_json_path) if presets_json_path is not None else (adir / "historical_presets.json" if artifacts_dir != ARTIFACTS_DIR else PRESETS_JSON_PATH)
        p_npz = Path(presets_npz_path) if presets_npz_path is not None else (adir / "historical_presets.npz" if artifacts_dir != ARTIFACTS_DIR else PRESETS_NPZ_PATH)

        self.model_service = ModelService(artifacts_dir=adir)
        self.scenario_service = ScenarioService()
        self.static_error: str | None = None
        try:
            self.impact_service: ImpactService | None = ImpactService(static_path=static_path)
        except Exception as exc:
            self.impact_service = None
            self.static_error = f"{type(exc).__name__}: {exc}"

        self.forecast_service = ForecastService(
            model_service=self.model_service,
            impact_service=self.impact_service,
            scenario_service=self.scenario_service,
            artifacts_dir=adir,
            reports_dir=Path(reports_dir),
            presets_json_path=p_json,
            presets_npz_path=p_npz,
            dataset_path=dataset_path,
        )


def create_app(container: BackendContainer | None = None) -> FastAPI:
    """Instantiate the FastAPI application bound to one BackendContainer."""
    app = FastAPI(title="MonsoonVerse Backend API", version="2.0.0")
    app.state.container = container or BackendContainer()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_cors_origins(),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )

    @app.exception_handler(ApiValidationError)
    async def _validation_handler(_request: Request, exc: ApiValidationError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

    app.include_router(api_router)
    return app


app = create_app()
