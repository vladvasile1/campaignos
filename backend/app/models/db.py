from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

import json

from dotenv import load_dotenv
from sqlalchemy import Column, JSON, event
from sqlmodel import Field, Session, SQLModel, create_engine, delete, select


APP_DIR = Path(__file__).resolve().parent.parent
SEED_DIR = APP_DIR / "seed"
DATABASE_PATH = APP_DIR / "campaign_os.db"
DATABASE_URL = f"sqlite:///{DATABASE_PATH.as_posix()}"

load_dotenv(APP_DIR / ".env")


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
    agency_brief: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSON, nullable=False),
    )
    creator_brief: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSON, nullable=False),
    )
    created_at: str = Field(default_factory=utc_now_iso)


class Deliverable(SQLModel, table=True):
    __tablename__ = "deliverables"

    id: str = Field(primary_key=True)
    campaign_id: str = Field(
        foreign_key="campaigns.id",
        index=True,
    )
    creator_id: str = Field(
        foreign_key="creators.id",
        index=True,
    )
    state: str = Field(default="BRIEFED")
    assignment_data: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSON, nullable=False),
    )
    submission_data: dict[str, Any] | None = Field(
        default=None,
        sa_column=Column(JSON, nullable=True),
    )
    audit_result: dict[str, Any] | None = Field(
        default=None,
        sa_column=Column(JSON, nullable=True),
    )
    approval_data: dict[str, Any] | None = Field(
        default=None,
        sa_column=Column(JSON, nullable=True),
    )
    updated_at: str = Field(default_factory=utc_now_iso)


class AuditLog(SQLModel, table=True):
    __tablename__ = "audit_logs"

    id: str = Field(primary_key=True)
    deliverable_id: str = Field(
        foreign_key="deliverables.id",
        index=True,
    )
    actor_role: str
    action: str
    details: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSON, nullable=False),
    )
    created_at: str = Field(default_factory=utc_now_iso)


engine = create_engine(
    DATABASE_URL,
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


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session


def ensure_demo_roster(session: Session) -> int:
    """
    Merge demo creators & posts from roster_demo.json without deleting
    any live OAuth creators (e.g. @marian.ilie23) already in the database.
    Returns the number of demo creators merged.
    """
    roster = json.loads(
        (SEED_DIR / "roster_demo.json").read_text(encoding="utf-8")
    )
    for item in roster:
        session.merge(
            Creator(
                id=item["id"],
                handle=item["handle"],
                name=item["name"],
                is_oauth_live=bool(item.get("is_oauth_live", False)),
                profile_data=item["profile_data"],
                created_at=item.get("created_at") or utc_now_iso(),
            )
        )
        for post in item.get("posts", []):
            session.merge(
                CreatorPost(
                    id=post["id"],
                    creator_id=item["id"],
                    post_data=post["post_data"],
                )
            )
    session.commit()
    return len(roster)


def init_db(seed_if_empty: bool = True) -> None:
    SQLModel.metadata.create_all(engine)

    if seed_if_empty:
        with Session(engine) as session:
            existing_creator = session.exec(
                select(Creator)
            ).first()

            if existing_creator is None:
                seed_demo_data(session, force_reset=False)
            else:
                existing_demo_creator = session.exec(
                    select(Creator).where(Creator.is_oauth_live == False)  # noqa: E712
                ).first()
                if existing_demo_creator is None:
                    ensure_demo_roster(session)


def build_default_demo_campaign() -> dict[str, Any]:
    brief_path = SEED_DIR / "demo_brief.txt"

    raw_brief_text = (
        brief_path.read_text(encoding="utf-8")
        if brief_path.exists()
        else "Brief complet VoltEdge Energy pentru Beach, Please! 2026..."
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
            "strategic_summary": (
                "Activare Gen Z pentru lansarea VoltEdge la Beach, Please!, "
                "focus pe energie și backstage."
            ),
            "target_audience": (
                "16-26 ani, România, fani festivaluri de muzică urbană"
            ),
            "desired_vibe": "Energic, dinamic, direct-to-camera",
            "target_keywords": [
                "festival", "beach please", "muzica", "energie", "nightlife"
            ],
            "objectives": [
                "Awareness pe segmentul Gen Z înainte și în timpul festivalului",
                "Asociere naturală a produsului cu atmosfera de scenă",
            ],
            "brand_safety_notes": (
                "Fără creatori asociați cu branduri concurente "
                "de băuturi energizante."
            ),
        },
        "creator_brief": {
            "execution_summary": (
                "Filmează un Reel energic de 15-30s în care integrezi natural "
                "doza VoltEdge în pregătirea pentru festival."
            ),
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
            "caption_template": (
                "Energie maximă înainte de show! Ne vedem la Beach, Please! "
                "#ad #BeachPlease"
            ),
            "pinned_comment_template": (
                "Parteneriat plătit cu @voltedge.ro ⚡ "
                "Ne vedem la scena VoltEdge!"
            ),
        },
        "created_at": "2026-12-11T10:15:00Z",
    }


def build_default_demo_deliverables() -> list[dict[str, Any]]:
    rows = [
        (
            "del_001", "cr_001", "festival_page", 3500, 96,
            "Audiență 84% Gen Z, postări recente cu comentarii organice despre Beach, Please!.",
        ),
        (
            "del_002", "cr_004", "creator_collab", 3800, 93,
            "Engagement 9.2% pe Gen Z, sketch-uri virale despre festivaluri cu comentarii directe despre Beach, Please!.",
        ),
        (
            "del_003", "cr_002", "festival_page", 3000, 91,
            "DJ activ în zona de festival & nightlife, ritm rapid-cut potrivit pentru brand de energie.",
        ),
        (
            "del_004", "cr_003", "creator_collab", 2500, 87,
            "GRWM și streetwear de festival cu public Gen Z și brand safety curat.",
        ),
    ]

    return [
        {
            "id": deliverable_id,
            "campaign_id": "cmp_voltedge_2026",
            "creator_id": creator_id,
            "state": "BRIEFED",
            "assignment_data": {
                "publish_mode": publish_mode,
                "format": "Reel",
                "fee_eur": fee_eur,
                "match_score": match_score,
                "match_reason": match_reason,
            },
            "submission_data": None,
            "audit_result": None,
            "approval_data": None,
            "updated_at": "2026-12-11T10:15:00Z",
        }
        for (
            deliverable_id,
            creator_id,
            publish_mode,
            fee_eur,
            match_score,
            match_reason,
        ) in rows
    ]


def seed_demo_data(
    session: Session,
    force_reset: bool = False,
) -> str:
    roster = json.loads(
        (SEED_DIR / "roster_demo.json").read_text(
            encoding="utf-8"
        )
    )

    campaign_data = build_default_demo_campaign()
    deliverables_data = build_default_demo_deliverables()

    if force_reset:
        for model in (
            AuditLog,
            Deliverable,
            Campaign,
            CreatorPost,
            Creator,
        ):
            session.exec(delete(model))

    for item in roster:
        session.merge(
            Creator(
                id=item["id"],
                handle=item["handle"],
                name=item["name"],
                is_oauth_live=bool(
                    item.get("is_oauth_live", False)
                ),
                profile_data=item["profile_data"],
                created_at=(
                    item.get("created_at") or utc_now_iso()
                ),
            )
        )

        for post in item.get("posts", []):
            session.merge(
                CreatorPost(
                    id=post["id"],
                    creator_id=item["id"],
                    post_data=post["post_data"],
                )
            )

    session.merge(Campaign(**campaign_data))

    for index, data in enumerate(
        deliverables_data,
        start=1,
    ):
        session.merge(Deliverable(**data))

        session.merge(
            AuditLog(
                id=f"log_seed_{index:03d}",
                deliverable_id=data["id"],
                actor_role="system",
                action="DELIVERABLE_BRIEFED",
                details={
                    "campaign_id": data["campaign_id"],
                    "creator_id": data["creator_id"],
                    "match_score": (
                        data["assignment_data"]["match_score"]
                    ),
                },
                created_at="2026-12-11T10:15:00Z",
            )
        )

    session.commit()
    return campaign_data["slug"]