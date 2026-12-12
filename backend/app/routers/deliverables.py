from __future__ import annotations

import hashlib
import json
import sys
import uuid
from pathlib import Path
from typing import Dict, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlmodel import Session, select

ROOT_DIR = Path(__file__).resolve().parent.parent.parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from agents.compliance_auditor import (
    audit_deliverable_multimodal,
    audit_live_post_compliance,
)
from app.models.db import (
    APP_DIR,
    AuditLog,
    Campaign,
    Creator,
    Deliverable,
    get_session,
    utc_now_iso,
)
from app.models.schemas import (
    ApproveDeliverableRequest,
    ApproveDeliverableResponse,
    AssignmentUpdateRequest,
    AuditDeliverableResponse,
    AuditLogListResponse,
    AuditLogOut,
    DeliverableOut,
    LiveStatsResponse,
    SendCreatorBriefRequest,
    SubmitLiveLinkRequest,
    SubmitLiveLinkResponse,
)
from app.services.state_machine import assert_transition
from app.services.youtube_client import (
    YouTubeClientError,
    fetch_youtube_video_details,
)
from app.services.creator_assignments import (
    assignment_data_for,
    brief_is_sent,
    send_creator_brief,
)

router = APIRouter(prefix="/api/deliverables", tags=["deliverables"])

UPLOADS_DIR = APP_DIR / "uploads"
MAX_VIDEO_BYTES = 50 * 1024 * 1024  # 50 MB (matches Nginx client_max_body_size)
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".m4v"}


def _to_deliverable_out(session: Session, deliverable: Deliverable) -> DeliverableOut:
    creator = session.get(Creator, deliverable.creator_id)
    return DeliverableOut(
        id=deliverable.id,
        campaign_id=deliverable.campaign_id,
        creator_id=deliverable.creator_id,
        creator_name=creator.name if creator else deliverable.creator_id,
        creator_handle=creator.handle if creator else "@unknown",
        state=deliverable.state,
        assignment_data=assignment_data_for(
            deliverable, creator
        ),
        submission_data=deliverable.submission_data,
        audit_result=deliverable.audit_result,
        approval_data=deliverable.approval_data,
        updated_at=deliverable.updated_at,
    )


@router.patch("/{deliverable_id}/assignment", response_model=DeliverableOut)
def update_deliverable_assignment(
    deliverable_id: str,
    payload: AssignmentUpdateRequest,
    session: Session = Depends(get_session),
) -> DeliverableOut:
    session.connection().exec_driver_sql("BEGIN IMMEDIATE")
    deliverable = session.get(Deliverable, deliverable_id)
    if deliverable is None:
        raise HTTPException(status_code=404, detail=f"Livrabilul '{deliverable_id}' nu există.")

    if brief_is_sent(deliverable):
        current = deliverable.assignment_data or {}
        requested = payload.model_dump(exclude_none=True)

        if any(
            value != current.get(key)
            for key, value in requested.items()
        ):
            session.rollback()
            raise HTTPException(
                status_code=409,
                detail=(
                    "Conditiile unui brief trimis "
                    "nu mai pot fi modificate."
                ),
            )

        session.commit()
        return _to_deliverable_out(session, deliverable)
    updated_assignment: Dict = dict(deliverable.assignment_data or {})
    changes: Dict = {}
    if payload.publish_mode is not None:
        updated_assignment["publish_mode"] = payload.publish_mode
        changes["publish_mode"] = payload.publish_mode
    if payload.format is not None:
        updated_assignment["format"] = payload.format
        changes["format"] = payload.format
    if payload.fee_eur is not None:
        updated_assignment["fee_eur"] = int(payload.fee_eur)
        changes["fee_eur"] = int(payload.fee_eur)

    now_iso = utc_now_iso()
    deliverable.assignment_data = updated_assignment
    deliverable.updated_at = now_iso
    session.add(deliverable)

    if changes:
        session.add(
            AuditLog(
                id=f"log_{uuid.uuid4().hex[:8]}",
                deliverable_id=deliverable.id,
                actor_role="agency",
                action="ASSIGNMENT_UPDATED",
                details=changes,
                created_at=now_iso,
            )
        )

    session.commit()
    session.refresh(deliverable)
    return _to_deliverable_out(session, deliverable)


@router.post("/{deliverable_id}/audit", response_model=AuditDeliverableResponse)
async def audit_deliverable(
    deliverable_id: str,
    caption_text: str = Form(...),
    pinned_comment_text: str = Form(...),
    media_file: Optional[UploadFile] = File(default=None),
    demo_variant: Optional[str] = Form(default=None),
    session: Session = Depends(get_session),
) -> AuditDeliverableResponse:
    deliverable = session.get(Deliverable, deliverable_id)
    if deliverable is None:
        raise HTTPException(
            status_code=404, detail=f"Livrabilul '{deliverable_id}' nu există."
        )

    if not brief_is_sent(deliverable):
        raise HTTPException(
            status_code=409,
            detail="Brief-ul nu a fost trimis acestui creator.",
        )

    campaign = session.get(Campaign, deliverable.campaign_id)
    if campaign is None:
        raise HTTPException(
            status_code=404, detail="Campania asociată livrabilului nu există."
        )

    normalized_variant: Optional[str] = None
    if demo_variant and demo_variant.strip():
        normalized_variant = demo_variant.strip().lower()
        if normalized_variant not in {"pass", "fail"}:
            raise HTTPException(
                status_code=400,
                detail="Parametrul 'demo_variant' trebuie să fie 'pass' sau 'fail'.",
            )

    has_upload = media_file is not None and bool(media_file.filename)
    if not has_upload and not normalized_variant:
        raise HTTPException(
            status_code=400,
            detail="Încarcă un fișier video (.mp4) sau selectează un 'demo_variant' ('pass' / 'fail').",
        )

    saved_video_path: Optional[Path] = None
    existing_media_url = (deliverable.submission_data or {}).get("draft_media_url")
    draft_media_url = existing_media_url or ""

    if has_upload and media_file is not None:
        ext = Path(media_file.filename or "draft.mp4").suffix.lower() or ".mp4"
        if ext not in ALLOWED_VIDEO_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Format video nesuportat ({ext}). Folosește .mp4, .mov sau .webm.",
            )

        video_bytes = await media_file.read()
        if not video_bytes:
            raise HTTPException(
                status_code=400, detail="Fișierul video încărcat este gol."
            )
        if len(video_bytes) > MAX_VIDEO_BYTES:
            raise HTTPException(
                status_code=413,
                detail="Fișierul video depășește limita maximă de 50 MB.",
            )

        UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
        filename = f"{deliverable.id}{ext}"
        saved_video_path = UPLOADS_DIR / filename
        saved_video_path.write_bytes(video_bytes)
        draft_media_url = f"/uploads/{filename}"
    elif normalized_variant:
        draft_media_url = existing_media_url or f"/uploads/demo_{normalized_variant}.mp4"

    try:
        assert_transition(deliverable.state, "AGENCY_REVIEW")
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))

    try:
        audit_output = audit_deliverable_multimodal(
            video_path=saved_video_path,
            creator_brief=(
                (deliverable.assignment_data or {})
                .get("creator_brief_snapshot")
                or campaign.creator_brief
                or {}
            ),
            caption_text=caption_text.strip(),
            pinned_comment_text=pinned_comment_text.strip(),
            brand_name=campaign.brand_name,
            campaign_title=campaign.title,
            demo_variant=normalized_variant,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Eroare la execuția agentului compliance_auditor: {exc}",
        )

    now_iso = utc_now_iso()
    submission_data = {
        "draft_media_url": draft_media_url,
        "caption_text": caption_text.strip(),
        "pinned_comment_text": pinned_comment_text.strip(),
        "live_url": (deliverable.submission_data or {}).get("live_url"),
    }
    audit_result_dict = audit_output.model_dump()

    deliverable.submission_data = submission_data
    deliverable.audit_result = audit_result_dict
    deliverable.approval_data = None
    deliverable.state = "AGENCY_REVIEW"
    deliverable.updated_at = now_iso
    session.add(deliverable)

    session.add(
        AuditLog(
            id=f"log_{uuid.uuid4().hex[:8]}",
            deliverable_id=deliverable.id,
            actor_role="ai_auditor",
            action="AI_AUDIT_COMPLETED",
            details={
                "compliance_score": audit_result_dict["compliance_score"],
                "approved_for_brand": audit_result_dict["approved_for_brand"],
                "demo_variant": normalized_variant,
                "draft_media_url": draft_media_url,
            },
            created_at=now_iso,
        )
    )
    session.commit()
    session.refresh(deliverable)

    return AuditDeliverableResponse(
        deliverable_id=deliverable.id,
        new_state=deliverable.state,
        submission_data=submission_data,
        audit_result=audit_result_dict,
    )


@router.post("/{deliverable_id}/approve", response_model=ApproveDeliverableResponse)
def approve_deliverable(
    deliverable_id: str,
    payload: ApproveDeliverableRequest,
    session: Session = Depends(get_session),
) -> ApproveDeliverableResponse:
    deliverable = session.get(Deliverable, deliverable_id)
    if deliverable is None:
        raise HTTPException(status_code=404, detail=f"Livrabilul '{deliverable_id}' nu există.")

    now_iso = utc_now_iso()
    actor_role = payload.actor_role or "agency"
    review_comment = (payload.review_comment or "").strip()

    if payload.action == "request_changes" and not review_comment:
        raise HTTPException(
            status_code=400,
            detail="Te rog introdu motivul respingerii și ce modificări sunt necesare.",
        )

    if payload.action == "approve":
        canonical = json.dumps(
            {
                "deliverable_id": deliverable.id,
                "campaign_id": deliverable.campaign_id,
                "creator_id": deliverable.creator_id,
                "submission_data": deliverable.submission_data,
                "audit_result": deliverable.audit_result,
                "approved_at": now_iso,
                "reviewed_by": actor_role,
                "review_comment": review_comment,
            },
            sort_keys=True,
            ensure_ascii=False,
        )
        approval_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        approval_data = {
            "brand_status": "APPROVED",
            "reviewed_by": actor_role,
            "reviewed_at": now_iso,
            "approval_hash": approval_hash,
            "approved_at": now_iso,
            "review_comment": review_comment,
        }
        deliverable.state = "APPROVED"
        deliverable.approval_data = approval_data
        if payload.live_url and deliverable.submission_data:
            sub = dict(deliverable.submission_data)
            sub["live_url"] = payload.live_url
            deliverable.submission_data = sub
        log_action = "BRAND_APPROVED" if actor_role == "brand" else "AGENCY_APPROVED"
    else:
        approval_data = {
            "brand_status": "REJECTED",
            "reviewed_by": actor_role,
            "reviewed_at": now_iso,
            "approval_hash": None,
            "approved_at": None,
            "review_comment": review_comment,
        }
        deliverable.state = "DRAFT_UPLOADED"
        deliverable.approval_data = approval_data
        log_action = (
            "BRAND_REJECTED" if actor_role == "brand" else "AGENCY_REQUESTED_CHANGES"
        )

    deliverable.updated_at = now_iso
    session.add(deliverable)
    session.add(
        AuditLog(
            id=f"log_{uuid.uuid4().hex[:8]}",
            deliverable_id=deliverable.id,
            actor_role=actor_role,
            action=log_action,
            details={
                "brand_status": approval_data["brand_status"],
                "review_comment": review_comment,
                "new_state": deliverable.state,
                "approval_hash": approval_data["approval_hash"],
            },
            created_at=now_iso,
        )
    )
    session.commit()

    return ApproveDeliverableResponse(
        deliverable_id=deliverable.id,
        new_state=deliverable.state,
        approval_data=approval_data,
    )


@router.post("/{deliverable_id}/live-link", response_model=SubmitLiveLinkResponse)
def submit_deliverable_live_link(
    deliverable_id: str,
    payload: SubmitLiveLinkRequest,
    session: Session = Depends(get_session),
) -> SubmitLiveLinkResponse:
    deliverable = session.get(Deliverable, deliverable_id)
    if deliverable is None:
        raise HTTPException(
            status_code=404,
            detail=f"Livrabilul '{deliverable_id}' nu există.",
        )

    is_brand_approved = (
        deliverable.state in {"APPROVED", "PUBLISHED"}
        or (deliverable.approval_data or {}).get("brand_status") == "APPROVED"
    )
    if not is_brand_approved:
        raise HTTPException(
            status_code=409,
            detail="Link-ul live poate fi adăugat doar după aprobarea videoclipului de către Brand.",
        )

    campaign = session.get(Campaign, deliverable.campaign_id)
    if campaign is None:
        raise HTTPException(
            status_code=404,
            detail="Campania asociată livrabilului nu există.",
        )

    try:
        yt_data = fetch_youtube_video_details(
            payload.live_url,
            include_comments=True,
        )
    except YouTubeClientError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

    creator_brief = (
        (deliverable.assignment_data or {}).get("creator_brief_snapshot")
        or campaign.creator_brief
        or {}
    )

    try:
        live_audit_result = audit_live_post_compliance(
            live_url=yt_data["live_url"],
            video_id=yt_data["video_id"],
            live_metadata=yt_data["metadata"],
            creator_brief=creator_brief,
            brand_name=campaign.brand_name,
            campaign_title=campaign.title,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Eroare la auditul AI al postării live: {exc}",
        )

    now_iso = utc_now_iso()
    submission_data: Dict = dict(deliverable.submission_data or {})
    submission_data.update(
        {
            "live_url": yt_data["live_url"],
            "live_platform": yt_data["platform"],
            "live_video_id": yt_data["video_id"],
            "live_submitted_at": now_iso,
            "live_metadata": yt_data["metadata"],
            "live_audit_result": live_audit_result,
            "live_stats": yt_data["stats"],
        }
    )

    deliverable.submission_data = submission_data
    deliverable.state = "PUBLISHED"
    deliverable.updated_at = now_iso
    session.add(deliverable)

    session.add(
        AuditLog(
            id=f"log_{uuid.uuid4().hex[:8]}",
            deliverable_id=deliverable.id,
            actor_role="creator",
            action="LIVE_LINK_SUBMITTED",
            details={
                "live_url": yt_data["live_url"],
                "live_platform": yt_data["platform"],
                "video_id": yt_data["video_id"],
                "privacy_status": yt_data["metadata"].get("privacy_status"),
            },
            created_at=now_iso,
        )
    )
    session.add(
        AuditLog(
            id=f"log_{uuid.uuid4().hex[:8]}",
            deliverable_id=deliverable.id,
            actor_role="ai_auditor",
            action="LIVE_AI_AUDIT_COMPLETED",
            details={
                "compliance_score": live_audit_result.get("compliance_score"),
                "approved_for_brand": live_audit_result.get("approved_for_brand"),
                "video_analyzed": live_audit_result.get("video_analyzed"),
            },
            created_at=now_iso,
        )
    )
    session.commit()
    session.refresh(deliverable)

    return SubmitLiveLinkResponse(
        deliverable_id=deliverable.id,
        new_state=deliverable.state,
        submission_data=submission_data,
        live_audit_result=live_audit_result,
        live_stats=yt_data["stats"],
    )


@router.get("/{deliverable_id}/live-stats", response_model=LiveStatsResponse)
def get_deliverable_live_stats(
    deliverable_id: str,
    session: Session = Depends(get_session),
) -> LiveStatsResponse:
    deliverable = session.get(Deliverable, deliverable_id)
    if deliverable is None:
        raise HTTPException(
            status_code=404,
            detail=f"Livrabilul '{deliverable_id}' nu există.",
        )

    submission = dict(deliverable.submission_data or {})
    live_url = (submission.get("live_url") or "").strip()
    if not live_url:
        raise HTTPException(
            status_code=404,
            detail="Nu există încă un link live salvat pentru acest livrabil.",
        )

    try:
        yt_data = fetch_youtube_video_details(
            live_url,
            include_comments=False,
        )
    except YouTubeClientError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

    submission["live_stats"] = yt_data["stats"]
    deliverable.submission_data = submission
    deliverable.updated_at = utc_now_iso()
    session.add(deliverable)
    session.commit()

    return LiveStatsResponse(
        deliverable_id=deliverable.id,
        live_url=yt_data["live_url"],
        live_stats=yt_data["stats"],
    )


@router.get("/{deliverable_id}/logs", response_model=AuditLogListResponse)
def get_deliverable_logs(
    deliverable_id: str,
    session: Session = Depends(get_session),
) -> AuditLogListResponse:
    logs = session.exec(
        select(AuditLog).where(AuditLog.deliverable_id == deliverable_id)
    ).all()
    logs.sort(key=lambda item: item.created_at or "", reverse=True)
    return AuditLogListResponse(
        logs=[
            AuditLogOut(
                id=item.id,
                deliverable_id=item.deliverable_id,
                actor_role=item.actor_role,
                action=item.action,
                details=item.details or {},
                created_at=item.created_at,
            )
            for item in logs
        ]
    )
@router.post(
    "/{deliverable_id}/send-brief",
    response_model=DeliverableOut,
)
def send_deliverable_brief(
    deliverable_id: str,
    payload: SendCreatorBriefRequest,
    session: Session = Depends(get_session),
):
    deliverable = send_creator_brief(
        session,
        deliverable_id,
        fee_eur=payload.fee_eur,
    )

    return _to_deliverable_out(session, deliverable)
