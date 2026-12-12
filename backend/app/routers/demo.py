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