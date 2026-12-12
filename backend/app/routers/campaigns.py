from __future__ import annotations

import os
import re
import sys
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlmodel import Session, select

# Ensure project root is importable for `agents.brief_parser`
ROOT_DIR = (
    Path(__file__).resolve()
    .parent.parent.parent.parent
)
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from starlette.concurrency import run_in_threadpool

from app.services.creator_assignments import assignment_data_for

from agents.brief_parser import extract_brief_text, parse_brief
from agents.creator_matcher import match_creators
from app.models.db import (
    AuditLog,
    Campaign,
    Creator,
    CreatorPost,
    Deliverable,
    build_default_demo_campaign,
    build_default_demo_deliverables,
    ensure_demo_roster,
    get_session,
    seed_demo_data,
    utc_now_iso,
)
from app.models.schemas import (
    CampaignDetailResponse,
    CampaignListResponse,
    CampaignOut,
    CampaignSummaryOut,
    DeliverableOut,
)

router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (text or "campaign").lower()).strip("-")
    return slug[:64] or "campaign"


def _unique_slug(session: Session, base_slug: str) -> str:
    candidate = base_slug
    counter = 2
    while session.exec(select(Campaign).where(Campaign.slug == candidate)).first() is not None:
        candidate = f"{base_slug}-{counter}"
        counter += 1
    return candidate


def _serialize_deliverables(session: Session, campaign_id: str) -> List[DeliverableOut]:
    deliverables = session.exec(
        select(Deliverable).where(Deliverable.campaign_id == campaign_id)
    ).all()

    creator_ids = list({d.creator_id for d in deliverables})
    creators_map: Dict[str, Creator] = {}
    if creator_ids:
        creators = session.exec(select(Creator).where(Creator.id.in_(creator_ids))).all()
        creators_map = {c.id: c for c in creators}

    items: List[DeliverableOut] = []
    for d in deliverables:
        creator = creators_map.get(d.creator_id)
        items.append(
            DeliverableOut(
                id=d.id,
                campaign_id=d.campaign_id,
                creator_id=d.creator_id,
                creator_name=creator.name if creator else d.creator_id,
                creator_handle=creator.handle if creator else "@unknown",
                state=d.state,
                assignment_data=assignment_data_for(d, creator),
                submission_data=d.submission_data,
                audit_result=d.audit_result,
                approval_data=d.approval_data,
                updated_at=d.updated_at,
            )
        )

    items.sort(
        key=lambda item: int((item.assignment_data or {}).get("match_score", 0)),
        reverse=True,
    )
    return items


def _build_campaign_detail(session: Session, campaign: Campaign) -> CampaignDetailResponse:
    return CampaignDetailResponse(
        campaign=CampaignOut(
            id=campaign.id,
            slug=campaign.slug,
            brand_name=campaign.brand_name,
            title=campaign.title,
            status=campaign.status,
            budget_eur=campaign.budget_eur,
            deadline_date=campaign.deadline_date,
            raw_brief_text=campaign.raw_brief_text,
            agency_brief=campaign.agency_brief or {},
            creator_brief=campaign.creator_brief or {},
            created_at=campaign.created_at,
        ),
        deliverables=_serialize_deliverables(session, campaign.id),
    )


def _match_creators_for_campaign(
    session: Session,
    agency_brief: Dict[str, Any],
    budget_eur: int,
) -> List[Dict[str, Any]]:
    """
    2-stage creator selection via agents/creator_matcher.py:
    Stage 1 (Deterministic Python filter) + Stage 2 (Semantic AI ranking + fallback).
    Always includes connected live OAuth test creators (e.g. @marian.ilie23).
    """
    all_creators = session.exec(select(Creator)).all()
    if not all_creators:
        return []

    creators_payload: List[Dict[str, Any]] = []
    for creator in all_creators:
        posts = session.exec(
            select(CreatorPost).where(CreatorPost.creator_id == creator.id)
        ).all()
        creators_payload.append(
            {
                "id": creator.id,
                "handle": creator.handle,
                "name": creator.name,
                "is_oauth_live": bool(creator.is_oauth_live),
                "profile_data": creator.profile_data or {},
                "posts": [
                    {"id": p.id, "post_data": p.post_data or {}}
                    for p in posts
                ],
            }
        )

    return match_creators(
        creators_with_posts=creators_payload,
        agency_brief=agency_brief,
        budget_eur=budget_eur,
        max_creators=None,
        always_include_live_oauth=False,
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.get("", response_model=CampaignListResponse)
def list_campaigns(session: Session = Depends(get_session)) -> CampaignListResponse:
    campaigns = session.exec(select(Campaign)).all()
    campaigns.sort(key=lambda c: c.created_at or "", reverse=True)
    return CampaignListResponse(
        campaigns=[
            CampaignSummaryOut(
                id=c.id,
                slug=c.slug,
                brand_name=c.brand_name,
                title=c.title,
                status=c.status,
                budget_eur=c.budget_eur,
                deadline_date=c.deadline_date,
                created_at=c.created_at,
            )
            for c in campaigns
        ]
    )

@router.post(
    "/parse-brief",
    response_model=CampaignDetailResponse,
)
async def parse_campaign_brief(
    brief_text: Optional[str] = Form(default=None),
    brief_file: Optional[UploadFile] = File(default=None),
    deadline_date: Optional[str] = Form(default=None),
    session: Session = Depends(get_session),
) -> CampaignDetailResponse:
    file_bytes = None
    filename = None

    if brief_file is not None and brief_file.filename:
        filename = brief_file.filename
        file_bytes = await brief_file.read()

    try:
        raw_brief_text = extract_brief_text(
            brief_text=brief_text,
            file_bytes=file_bytes,
            filename=filename,
        )
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Brief-ul nu a putut fi citit.",
        ) from None

    try:
        parsed = await run_in_threadpool(
            parse_brief,
            raw_brief_text=raw_brief_text,
            deadline_date=deadline_date,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=(
                "Brief-ul nu a putut fi interpretat "
                f"({type(exc).__name__})."
            ),
        ) from None

    agency_brief_dict = parsed.agency_brief.model_dump()
    creator_brief_dict = parsed.creator_brief.model_dump()

    # Include rosterul demo alaturi de conturile OAuth.
    demo_creator = session.exec(
        select(Creator).where(
            Creator.is_oauth_live == False
        )
    ).first()

    if demo_creator is None:
        ensure_demo_roster(session)

    session.commit()

    try:
        # Apelul AI ruleaza fara a bloca bucla HTTP
        # si inainte de tranzactia de scriere a campaniei.
        matched = await run_in_threadpool(
            _match_creators_for_campaign,
            session=session,
            agency_brief=agency_brief_dict,
            budget_eur=parsed.budget_eur,
        )

        session.rollback()
        session.connection().exec_driver_sql("BEGIN IMMEDIATE")

        now_iso = utc_now_iso()

        campaign = Campaign(
            id=f"cmp_{uuid.uuid4().hex[:8]}",
            slug=_unique_slug(
                session,
                _slugify(parsed.title or parsed.brand_name),
            ),
            brand_name=parsed.brand_name,
            title=parsed.title,
            status="ACTIVE",
            budget_eur=parsed.budget_eur,
            deadline_date=parsed.deadline_date,
            raw_brief_text=raw_brief_text,
            agency_brief=agency_brief_dict,
            creator_brief=creator_brief_dict,
            created_at=now_iso,
        )

        session.add(campaign)
        session.flush()

        for item in matched:
            deliv_id = f"del_{uuid.uuid4().hex[:8]}"

            deliverable = Deliverable(
                id=deliv_id,
                campaign_id=campaign.id,
                creator_id=item["creator_id"],
                state="BRIEFED",
                assignment_data={
                    "publish_mode": item["publish_mode"],
                    "format": "Reel",
                    "fee_eur": item["fee_eur"],
                    "match_score": item["match_score"],
                    "match_reason": item["match_reason"],
                    "creator_is_oauth_live": item[
                        "creator_is_oauth_live"
                    ],
                    "creator_selected": False,
                    "brief_sent_at": None,
                    "creator_brief_snapshot": None,
                },
                submission_data=None,
                audit_result=None,
                approval_data=None,
                updated_at=now_iso,
            )

            session.add(deliverable)
            session.flush()

            session.add(AuditLog(
                id=f"log_{uuid.uuid4().hex[:8]}",
                deliverable_id=deliv_id,
                actor_role="ai_matcher",
                action="CREATOR_RECOMMENDED",
                details={
                    "campaign_id": campaign.id,
                    "creator_id": item["creator_id"],
                    "match_score": item["match_score"],
                },
                created_at=now_iso,
            ))

        session.commit()
        session.refresh(campaign)

    except Exception as exc:
        session.rollback()
        raise HTTPException(
            status_code=503,
            detail=(
                "Campania si clasamentul nu au putut fi salvate "
                f"({type(exc).__name__})."
            ),
        ) from None

    return _build_campaign_detail(session, campaign)


@router.post("/demo-brief", response_model=CampaignDetailResponse)
def load_demo_brief(session: Session = Depends(get_session)) -> CampaignDetailResponse:
    # Ensure demo roster exists alongside any live OAuth creators (e.g. @marian.ilie23)
    if session.exec(select(Creator).where(Creator.is_oauth_live == False)).first() is None:  # noqa: E712
        ensure_demo_roster(session)

    demo_data = build_default_demo_campaign()
    existing = session.exec(
        select(Campaign).where(Campaign.slug == demo_data["slug"])
    ).first()

    if existing is None:
        existing = Campaign(**demo_data)
        session.add(existing)
        session.flush()
        for deliv in build_default_demo_deliverables():
            session.merge(Deliverable(**deliv))
        session.commit()
        session.refresh(existing)




@router.get("/{slug}", response_model=CampaignDetailResponse)
def get_campaign_by_slug(slug: str, session: Session = Depends(get_session)) -> CampaignDetailResponse:
    campaign = session.exec(select(Campaign).where(Campaign.slug == slug)).first()
    if campaign is None:
        raise HTTPException(status_code=404, detail=f"Campania '{slug}' nu a fost găsită.")
    return _build_campaign_detail(session, campaign)
