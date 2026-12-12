from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.models.db import get_session, seed_demo_data
from app.models.schemas import DemoResetResponse

router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.post("/reset", response_model=DemoResetResponse)
def reset_demo_database(session: Session = Depends(get_session)) -> DemoResetResponse:
    default_slug = seed_demo_data(session, force_reset=True)
    return DemoResetResponse(status="reset_ok", default_slug=default_slug)
