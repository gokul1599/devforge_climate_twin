"""Root router composition combining official Round 1 and dashboard endpoints."""
from __future__ import annotations

from fastapi import APIRouter

from backend.api.dashboard import router as dashboard_router
from backend.api.official import router as official_router

api_router = APIRouter()
api_router.include_router(official_router)
api_router.include_router(dashboard_router)
