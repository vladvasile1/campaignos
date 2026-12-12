from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

from sqlalchemy import Column, JSON, event
from sqlmodel import Field, Session, SQLModel, create_engine


APP_DIR = Path(__file__).resolve().parents[1]
DATABASE_PATH = APP_DIR / "campaign_os.db"


def utc_now_iso() -> str:
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z")
    )


class Creator(SQLModel, table=True):
    __tablename__ = "creators"

    id: str = Field(
        default_factory=lambda: f"cr_{uuid4().hex}",
        primary_key=True,
    )
    handle: str = Field(unique=True, index=True)
    name: str
    is_oauth_live: bool = Field(default=False)
    profile_data: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSON, nullable=False),
    )
    created_at: str = Field(default_factory=utc_now_iso)


class CreatorPost(SQLModel, table=True):
    __tablename__ = "creator_posts"

    id: str = Field(
        default_factory=lambda: f"post_{uuid4().hex}",
        primary_key=True,
    )
    creator_id: str = Field(
        foreign_key="creators.id",
        index=True,
    )
    post_data: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSON, nullable=False),
    )


engine = create_engine(
    f"sqlite:///{DATABASE_PATH}",
    connect_args={
        "check_same_thread": False,
        "timeout": 30,
    },
)


@event.listens_for(engine, "connect")
def enable_foreign_keys(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def init_db() -> None:
    SQLModel.metadata.create_all(engine)


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session