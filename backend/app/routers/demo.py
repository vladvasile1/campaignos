import os
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlmodel import Session

from app.models.db import get_session, seed_demo_data
from app.models.schemas import (
    DemoResetResponse,
    HealthResponse,
)


router = APIRouter(
    prefix="/api",
    tags=["infrastructure"],
)

SessionDependency = Annotated[Session, Depends(get_session)]


@router.get("/health", response_model=HealthResponse)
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


@router.post(
    "/demo/reset",
    response_model=DemoResetResponse,
)
def reset_demo_database(session: SessionDependency):
    default_slug = seed_demo_data(
        session,
        force_reset=True,
    )

    return {
        "status": "reset_ok",
        "default_slug": default_slug,
    }