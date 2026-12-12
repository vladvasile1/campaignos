<<<<<<< HEAD
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Generator, Optional

from dotenv import load_dotenv
from sqlalchemy import Column, JSON
from sqlmodel import Field, Session, SQLModel, create_engine, delete, select

# Resolve project root (campaignos/) & backend/ and load backend .env
ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]
SEED_DIR = Path(__file__).resolve().parents[1] / "seed"
load_dotenv(BACKEND_DIR / ".env")


def _resolve_database_url() -> str:
    raw_url = os.getenv("DATABASE_URL", "sqlite:///./campaign_os.db").strip()
    if raw_url.startswith("sqlite:///./"):
        rel_path = raw_url[len("sqlite:///./") :]
        abs_path = (ROOT_DIR / rel_path).resolve()
        return f"sqlite:///{abs_path.as_posix()}"
    return raw_url


DATABASE_URL = _resolve_database_url()
engine = create_engine(
    DATABASE_URL,
    echo=False,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ---------------------------------------------------------------------------
# 5 SQLModel Tables (Strict snake_case, hybrid relational + JSON)
# ---------------------------------------------------------------------------
=======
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
>>>>>>> 520db8c717f8cbcf8f4c6d22467b343972e3e99f


class Creator(SQLModel, table=True):
    __tablename__ = "creators"

<<<<<<< HEAD
    id: str = Field(primary_key=True)
    handle: str = Field(unique=True, index=True)
    name: str
    is_oauth_live: bool = Field(default=False)
    profile_data: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
=======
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
>>>>>>> 520db8c717f8cbcf8f4c6d22467b343972e3e99f
    created_at: str = Field(default_factory=utc_now_iso)


class CreatorPost(SQLModel, table=True):
    __tablename__ = "creator_posts"

<<<<<<< HEAD
    id: str = Field(primary_key=True)
    creator_id: str = Field(foreign_key="creators.id", index=True)
    post_data: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))


class Campaign(SQLModel, table=True):
    __tablename__ = "campaigns"

    id: str = Field(primary_key=True)
    slug: str = Field(unique=True, index=True)
    brand_name: str
    title: str
    status: str = Field(default="DRAFT")
    budget_eur: int = Field(default=0)
    deadline_date: str = Field(default="")
    raw_brief_text: str = Field(default="")
    agency_brief: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    creator_brief: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: str = Field(default_factory=utc_now_iso)


class Deliverable(SQLModel, table=True):
    __tablename__ = "deliverables"

    id: str = Field(primary_key=True)
    campaign_id: str = Field(foreign_key="campaigns.id", index=True)
    creator_id: str = Field(foreign_key="creators.id", index=True)
    state: str = Field(default="BRIEFED")
    assignment_data: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    submission_data: Optional[Dict[str, Any]] = Field(default=None, sa_column=Column(JSON, nullable=True))
    audit_result: Optional[Dict[str, Any]] = Field(default=None, sa_column=Column(JSON, nullable=True))
    approval_data: Optional[Dict[str, Any]] = Field(default=None, sa_column=Column(JSON, nullable=True))
    updated_at: str = Field(default_factory=utc_now_iso)


class AuditLog(SQLModel, table=True):
    __tablename__ = "audit_logs"

    id: str = Field(primary_key=True)
    deliverable_id: str = Field(foreign_key="deliverables.id", index=True)
    actor_role: str
    action: str
    details: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: str = Field(default_factory=utc_now_iso)


# ---------------------------------------------------------------------------
# Engine lifecycle & Demo Seed
# ---------------------------------------------------------------------------


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session


def init_db(seed_if_empty: bool = True) -> None:
    SQLModel.metadata.create_all(engine)
    if seed_if_empty:
        with Session(engine) as session:
            existing_creator = session.exec(select(Creator)).first()
            if existing_creator is None:
                seed_demo_data(session, force_reset=False)


def build_default_demo_campaign() -> Dict[str, Any]:
    brief_path = SEED_DIR / "demo_brief.txt"
    raw_brief_text = brief_path.read_text(encoding="utf-8") if brief_path.exists() else (
        "Brief complet VoltEdge Energy pentru Beach, Please! 2026..."
    )
    return {
        "id": "cmp_voltedge_2026",
        "slug": "voltedge-beach-please-2026",
        "brand_name": "VoltEdge Energy",
        "title": "VoltEdge × Beach, Please! 2026 Activation",
        "status": "ACTIVE",
        "budget_eur": 15000,
        "deadline_date": "2026-12-20",
        "raw_brief_text": raw_brief_text,
        "agency_brief": {
            "min_avg_views": 150000,
            "min_engagement_rate": 5.5,
            "strategic_summary": "Activare Gen Z pentru lansarea VoltEdge la Beach, Please!, focus pe energie și backstage.",
            "target_audience": "16-26 ani, România, fani festivaluri de muzică urbană",
            "desired_vibe": "Energic, dinamic, direct-to-camera",
            "target_keywords": ["festival", "beach please", "muzica", "energie", "nightlife"],
            "objectives": [
                "Awareness pe segmentul Gen Z înainte și în timpul festivalului",
                "Asociere naturală a produsului cu atmosfera de scenă",
            ],
            "brand_safety_notes": "Fără creatori asociați cu branduri concurente de băuturi energizante.",
        },
        "creator_brief": {
            "execution_summary": "Filmează un Reel energic de 15-30s în care integrezi natural doza VoltEdge în pregătirea pentru festival.",
            "brief_5_points": [
                "1. Arată doza VoltEdge clar în primele 5 secunde ale clipului (minim 3s).",
                "2. Spune natural: 'Ne vedem la scena VoltEdge de la Beach, Please!'",
                "3. Păstrează un ritm dinamic, specific atmosferei de festival.",
                "4. Folosește descrierea și comentariul fixat din brief.",
                "5. Verifică fundalul: fără alte branduri de băuturi în cadru.",
            ],
            "mandatory_rules": [
                "Doza VoltEdge Energy vizibilă clar în cadru minim 3 secunde",
                "Menționare verbală VoltEdge și Beach, Please!",
                "Marcaj legal #ad sau Parteneriat Plătit",
                "Mențiune @voltedge.ro în comentariul fixat / descriere",
                "Fără logo-uri de băuturi concurente în fundal",
            ],
            "caption_template": "Energie maximă înainte de show! Ne vedem la Beach, Please! #ad #BeachPlease",
            "pinned_comment_template": "Parteneriat plătit cu @voltedge.ro ⚡ Ne vedem la scena VoltEdge!",
        },
        "created_at": "2026-12-11T10:15:00Z",
    }


def build_default_demo_deliverables() -> list[Dict[str, Any]]:
    return [
        {
            "id": "del_001",
            "campaign_id": "cmp_voltedge_2026",
            "creator_id": "cr_001",
            "state": "BRIEFED",
            "assignment_data": {
                "publish_mode": "festival_page",
                "format": "Reel",
                "fee_eur": 3500,
                "match_score": 96,
                "match_reason": "Audiență 84% Gen Z, postări recente cu comentarii organice despre Beach, Please!.",
            },
            "submission_data": None,
            "audit_result": None,
            "approval_data": None,
            "updated_at": "2026-12-11T10:15:00Z",
        },
        {
            "id": "del_002",
            "campaign_id": "cmp_voltedge_2026",
            "creator_id": "cr_004",
            "state": "BRIEFED",
            "assignment_data": {
                "publish_mode": "creator_collab",
                "format": "Reel",
                "fee_eur": 3800,
                "match_score": 93,
                "match_reason": "Engagement 9.2% pe Gen Z, sketch-uri virale despre festivaluri cu comentarii directe despre Beach, Please!.",
            },
            "submission_data": None,
            "audit_result": None,
            "approval_data": None,
            "updated_at": "2026-12-11T10:15:00Z",
        },
        {
            "id": "del_003",
            "campaign_id": "cmp_voltedge_2026",
            "creator_id": "cr_002",
            "state": "BRIEFED",
            "assignment_data": {
                "publish_mode": "festival_page",
                "format": "Reel",
                "fee_eur": 3000,
                "match_score": 91,
                "match_reason": "DJ activ în zona de festival & nightlife, ritm rapid-cut potrivit pentru brand de energie.",
            },
            "submission_data": None,
            "audit_result": None,
            "approval_data": None,
            "updated_at": "2026-12-11T10:15:00Z",
        },
        {
            "id": "del_004",
            "campaign_id": "cmp_voltedge_2026",
            "creator_id": "cr_003",
            "state": "BRIEFED",
            "assignment_data": {
                "publish_mode": "creator_collab",
                "format": "Reel",
                "fee_eur": 2500,
                "match_score": 87,
                "match_reason": "GRWM și streetwear de festival cu public Gen Z și brand safety curat.",
            },
            "submission_data": None,
            "audit_result": None,
            "approval_data": None,
            "updated_at": "2026-12-11T10:15:00Z",
        },
    ]


def seed_demo_data(session: Session, force_reset: bool = False) -> str:
    if force_reset:
        session.exec(delete(AuditLog))
        session.exec(delete(Deliverable))
        session.exec(delete(Campaign))
        session.exec(delete(CreatorPost))
        session.exec(delete(Creator))
        session.commit()

    roster_path = SEED_DIR / "roster_demo.json"
    roster = json.loads(roster_path.read_text(encoding="utf-8"))

    for item in roster:
        creator = Creator(
            id=item["id"],
            handle=item["handle"],
            name=item["name"],
            is_oauth_live=bool(item.get("is_oauth_live", False)),
            profile_data=item["profile_data"],
            created_at=item.get("created_at", utc_now_iso()),
        )
        session.merge(creator)

        for post in item.get("posts", []):
            creator_post = CreatorPost(
                id=post["id"],
                creator_id=item["id"],
                post_data=post["post_data"],
            )
            session.merge(creator_post)

    demo_campaign_data = build_default_demo_campaign()
    session.merge(Campaign(**demo_campaign_data))

    for idx, deliv_data in enumerate(build_default_demo_deliverables(), start=1):
        session.merge(Deliverable(**deliv_data))
        session.merge(
            AuditLog(
                id=f"log_seed_{idx:03d}",
                deliverable_id=deliv_data["id"],
                actor_role="system",
                action="DELIVERABLE_BRIEFED",
                details={
                    "campaign_id": deliv_data["campaign_id"],
                    "creator_id": deliv_data["creator_id"],
                    "match_score": deliv_data["assignment_data"]["match_score"],
                },
                created_at="2026-12-11T10:15:00Z",
            )
        )

    session.commit()
    return demo_campaign_data["slug"]
=======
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
>>>>>>> 520db8c717f8cbcf8f4c6d22467b343972e3e99f
