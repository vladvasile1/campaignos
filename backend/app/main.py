<<<<<<< HEAD
from __future__ import annotations

import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]
for _p in (str(ROOT_DIR), str(BACKEND_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

load_dotenv(BACKEND_DIR / ".env")

from app.models.db import init_db
from app.models.schemas import HealthResponse, ProvidersStatus
from app.routers.campaigns import router as campaigns_router
from app.routers.creators import router as creators_router
from app.routers.deliverables import router as deliverables_router
from app.routers.demo import router as demo_router

app = FastAPI(
    title="CampaignOS API",
    version="0.1.0",
    description="Campaign & Talent OS — Agency Brief Parser, Creator Matching & Multimodal Audit",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOADS_DIR = ROOT_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

app.include_router(campaigns_router)
app.include_router(creators_router)
app.include_router(deliverables_router)
app.include_router(demo_router)


@app.on_event("startup")
def on_startup() -> None:
    init_db(seed_if_empty=True)


@app.get("/api/health", response_model=HealthResponse, tags=["health"])
def health_check() -> HealthResponse:
    return HealthResponse(
        status="ok",
        app="CampaignOS",
        db="campaign_os.db",
        providers=ProvidersStatus(
            gemini_configured=bool(os.getenv("GEMINI_API_KEY", "").strip()),
            openai_configured=bool(os.getenv("OPENAI_API_KEY", "").strip()),
        ),
    )
=======
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI

from models.db import APP_DIR, init_db
from routers import creators, demo


load_dotenv(APP_DIR / ".env")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="CampaignOS",
    lifespan=lifespan,
)

app.include_router(demo.router)
app.include_router(creators.router)
>>>>>>> 520db8c717f8cbcf8f4c6d22467b343972e3e99f
