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

from agents.brief_parser import extract_brief_text, parse_brief
from app.models.db import (
    AuditLog,
    Campaign,
    Creator,
    CreatorPost,
    Deliverable,
    build_default_demo_campaign,
    build_default_demo_deliverables,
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
                assignment_data=d.assignment_data or {},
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
) -> List[Tuple[Creator, int, str]]:
    """
    2-stage creator selection:
    Stage 1 (Deterministic Python filter): avg_views, engagement_rate, rate_card_eur <= budget_eur.
    Stage 2 (Semantic keyword/post/comment ranking): scores candidates using profile_data + posts + sample_comments.
    """
    all_creators = session.exec(select(Creator)).all()
    if not all_creators:
        return []

    min_views = int(agency_brief.get("min_avg_views", 0) or 0)
    min_er = float(agency_brief.get("min_engagement_rate", 0.0) or 0.0)
    keywords = [str(k).lower().strip() for k in (agency_brief.get("target_keywords") or []) if k]
    brand_safety = str(agency_brief.get("brand_safety_notes", "")).lower()

    # Stage 1: deterministic filter
    eligible: List[Creator] = []
    for creator in all_creators:
        profile = creator.profile_data or {}
        avg_views = int(profile.get("avg_views", 0) or 0)
        er = float(profile.get("engagement_rate", 0.0) or 0.0)
        rate_card = int(profile.get("rate_card_eur", 2000) or 2000)

        if avg_views >= min_views and er >= min_er and (budget_eur <= 0 or rate_card <= budget_eur):
            eligible.append(creator)

    # Relax stage 1 gracefully if strict thresholds filtered everyone out
    candidates = eligible if eligible else all_creators

    # Stage 2: semantic scoring across profile, posts, and sample comments
    scored: List[Tuple[Creator, int, str]] = []
    for creator in candidates:
        profile = creator.profile_data or {}
        posts = session.exec(
            select(CreatorPost).where(CreatorPost.creator_id == creator.id)
        ).all()

        searchable_chunks = [
            str(profile.get("bio", "")),
            str(profile.get("category", "")),
            str(profile.get("audience", "")),
            str(profile.get("tone_of_voice", "")),
            " ".join(str(t) for t in (profile.get("brand_fit_tags") or [])),
        ]
        comment_hits: List[str] = []
        for post in posts:
            pdata = post.post_data or {}
            searchable_chunks.append(str(pdata.get("caption", "")))
            for comment in pdata.get("sample_comments") or []:
                ctext = str(comment.get("text", ""))
                searchable_chunks.append(ctext)
                if any(kw in ctext.lower() for kw in keywords):
                    comment_hits.append(ctext)

        haystack = " ".join(searchable_chunks).lower()
        matched_keywords = [kw for kw in keywords if kw in haystack]

        avg_views = int(profile.get("avg_views", 0) or 0)
        er = float(profile.get("engagement_rate", 0.0) or 0.0)

        # Base score from deterministic metrics + keyword overlap
        score = 62
        if eligible:
            score += 10
        score += min(18, len(matched_keywords) * 5)
        if er >= max(min_er, 6.0):
            score += 5
        if avg_views >= max(min_views * 2, 250000):
            score += 4
        if comment_hits:
            score += 4

        # Simple brand safety penalty if competitor beverage mentioned in posts
        if "energizant" in brand_safety or "concurent" in brand_safety:
            if any(comp in haystack for comp in ("red bull", "monster energy", "hell energy")):
                score -= 25

        score = max(45, min(98, score))

        reasons: List[str] = []
        if matched_keywords:
            reasons.append(f"Potrivire semantică pe: {', '.join(matched_keywords[:4])}")
        if comment_hits:
            reasons.append("comentarii organice relevante în postările recente")
        reasons.append(f"{avg_views:,} avg views & {er:.1f}% ER".replace(",", "."))
        match_reason = "; ".join(reasons) + "."

        scored.append((creator, score, match_reason))

    scored.sort(key=lambda item: item[1], reverse=True)

    # Select top creators within total campaign budget (up to 4 creators)
    selected: List[Tuple[Creator, int, str]] = []
    running_budget = 0
    for creator, score, reason in scored:
        fee = int((creator.profile_data or {}).get("rate_card_eur", 2500) or 2500)
        if budget_eur > 0 and selected and (running_budget + fee > budget_eur):
            continue
        selected.append((creator, score, reason))
        running_budget += fee
        if len(selected) >= 4:
            break

    return selected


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


@router.post("/parse-brief", response_model=CampaignDetailResponse)
async def parse_campaign_brief(
    brief_text: Optional[str] = Form(default=None),
    brief_file: Optional[UploadFile] = File(default=None),
    deadline_date: Optional[str] = Form(default=None),
    session: Session = Depends(get_session),
) -> CampaignDetailResponse:
    file_bytes: Optional[bytes] = None
    filename: Optional[str] = None
    if brief_file is not None and brief_file.filename:
        filename = brief_file.filename
        file_bytes = await brief_file.read()

    try:
        raw_brief_text = extract_brief_text(
            brief_text=brief_text,
            file_bytes=file_bytes,
            filename=filename,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Nu s-a putut citi fișierul brief: {exc}")

    try:
        parsed = parse_brief(
            raw_brief_text=raw_brief_text,
            deadline_date=deadline_date,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Eroare la execuția agentului brief_parser: {exc}")

    now_iso = utc_now_iso()
    campaign_id = f"cmp_{uuid.uuid4().hex[:8]}"
    slug = _unique_slug(session, _slugify(parsed.title or parsed.brand_name))

    agency_brief_dict = parsed.agency_brief.model_dump()
    creator_brief_dict = parsed.creator_brief.model_dump()

    campaign = Campaign(
        id=campaign_id,
        slug=slug,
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

    # Ensure demo roster exists if DB was empty
    if session.exec(select(Creator)).first() is None:
        seed_demo_data(session, force_reset=False)

    matched = _match_creators_for_campaign(
        session=session,
        agency_brief=agency_brief_dict,
        budget_eur=parsed.budget_eur,
    )

    for idx, (creator, match_score, match_reason) in enumerate(matched):
        deliv_id = f"del_{uuid.uuid4().hex[:8]}"
        fee_eur = int((creator.profile_data or {}).get("rate_card_eur", 2500) or 2500)
        publish_mode = "festival_page" if idx % 2 == 0 else "creator_collab"

        deliverable = Deliverable(
            id=deliv_id,
            campaign_id=campaign.id,
            creator_id=creator.id,
            state="BRIEFED",
            assignment_data={
                "publish_mode": publish_mode,
                "format": "Reel",
                "fee_eur": fee_eur,
                "match_score": match_score,
                "match_reason": match_reason,
            },
            submission_data=None,
            audit_result=None,
            approval_data=None,
            updated_at=now_iso,
        )
        session.add(deliverable)
        session.add(
            AuditLog(
                id=f"log_{uuid.uuid4().hex[:8]}",
                deliverable_id=deliv_id,
                actor_role="agency",
                action="DELIVERABLE_BRIEFED",
                details={
                    "campaign_id": campaign.id,
                    "creator_id": creator.id,
                    "match_score": match_score,
                    "source": "brief_parser",
                },
                created_at=now_iso,
            )
        )

    session.commit()
    session.refresh(campaign)
    return _build_campaign_detail(session, campaign)


@router.post("/demo-brief", response_model=CampaignDetailResponse)
def load_demo_brief(session: Session = Depends(get_session)) -> CampaignDetailResponse:
    demo_data = build_default_demo_campaign()
    existing = session.exec(
        select(Campaign).where(Campaign.slug == demo_data["slug"])
    ).first()

    if existing is None:
        if session.exec(select(Creator)).first() is None:
            seed_demo_data(session, force_reset=False)
            existing = session.exec(
                select(Campaign).where(Campaign.slug == demo_data["slug"])
            ).first()
        else:
            existing = Campaign(**demo_data)
            session.add(existing)
            for deliv in build_default_demo_deliverables():
                session.merge(Deliverable(**deliv))
            session.commit()
            session.refresh(existing)

    return _build_campaign_detail(session, existing)


@router.get("/{slug}", response_model=CampaignDetailResponse)
def get_campaign_by_slug(slug: str, session: Session = Depends(get_session)) -> CampaignDetailResponse:
    campaign = session.exec(select(Campaign).where(Campaign.slug == slug)).first()
    if campaign is None:
        raise HTTPException(status_code=404, detail=f"Campania '{slug}' nu a fost găsită.")
    return _build_campaign_detail(session, campaign)
