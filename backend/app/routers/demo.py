<<<<<<< HEAD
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
=======
import os
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlmodel import Session

from models.db import get_session


router = APIRouter(prefix="/api", tags=["infrastructure"])

SessionDependency = Annotated[Session, Depends(get_session)]


@router.get("/health")
def health(session: SessionDependency):
    session.execute(text("SELECT 1")).scalar_one()

    return {
        "status": "ok",
        "app": "CampaignOS",
        "db": "campaign_os.db",
        "providers": {
            "gemini_configured": bool(
                os.getenv("GEMINI_API_KEY", "").strip()
            ),
            "openai_configured": bool(
                os.getenv("OPENAI_API_KEY", "").strip()
            ),
        },
    }
>>>>>>> 520db8c717f8cbcf8f4c6d22467b343972e3e99f
