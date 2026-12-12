from contextlib import asynccontextmanager
from pathlib import Path

import sys

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles


APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
PROJECT_ROOT = BACKEND_DIR.parent

for directory in (APP_DIR, BACKEND_DIR, PROJECT_ROOT):
    value = str(directory)

    if value not in sys.path:
        sys.path.insert(0, value)

load_dotenv(APP_DIR / ".env")

from app.models.db import init_db
from app.services.creator_profiling import recover_interrupted_profiles
from app.routers import (
    auth_instagram,
    campaigns,
    creators,
    deliverables,
    demo,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db(seed_if_empty=True)
    recover_interrupted_profiles()
    yield


app = FastAPI(
    title="CampaignOS",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://app.w-digitalsolutions.ro",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOADS_DIR = APP_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

app.mount(
    "/uploads",
    StaticFiles(directory=str(UPLOADS_DIR)),
    name="uploads",
)

app.include_router(demo.router)
app.include_router(creators.router)
app.include_router(auth_instagram.router)
app.include_router(campaigns.router)
app.include_router(deliverables.router)