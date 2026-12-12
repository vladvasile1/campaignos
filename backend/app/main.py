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