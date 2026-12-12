from __future__ import annotations

import hashlib
import json
import uuid
from typing import Dict

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from app.models.db import AuditLog, Creator, Deliverable, get_session, utc_now_iso
from app.models.schemas import (
    ApproveDeliverableRequest,
    ApproveDeliverableResponse,
    AssignmentUpdateRequest,
    AuditLogListResponse,
    AuditLogOut,
    DeliverableOut,
)

router = APIRouter(prefix="/api/deliverables", tags=["deliverables"])


def _to_deliverable_out(session: Session, deliverable: Deliverable) -> DeliverableOut:
    creator = session.get(Creator, deliverable.creator_id)
    return DeliverableOut(
        id=deliverable.id,
        campaign_id=deliverable.campaign_id,
        creator_id=deliverable.creator_id,
        creator_name=creator.name if creator else deliverable.creator_id,
        creator_handle=creator.handle if creator else "@unknown",
        state=deliverable.state,
        assignment_data=deliverable.assignment_data or {},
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
    deliverable = session.get(Deliverable, deliverable_id)
    if deliverable is None:
        raise HTTPException(status_code=404, detail=f"Livrabilul '{deliverable_id}' nu există.")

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
    if payload.action == "approve":
        canonical = json.dumps(
            {
                "deliverable_id": deliverable.id,
                "campaign_id": deliverable.campaign_id,
                "creator_id": deliverable.creator_id,
                "submission_data": deliverable.submission_data,
                "audit_result": deliverable.audit_result,
                "approved_at": now_iso,
                "review_comment": payload.review_comment,
            },
            sort_keys=True,
            ensure_ascii=False,
        )
        approval_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        approval_data = {
            "approval_hash": approval_hash,
            "approved_at": now_iso,
            "review_comment": payload.review_comment,
        }
        deliverable.state = "APPROVED"
        deliverable.approval_data = approval_data
        if payload.live_url and deliverable.submission_data:
            sub = dict(deliverable.submission_data)
            sub["live_url"] = payload.live_url
            deliverable.submission_data = sub
        log_action = "AGENCY_APPROVED"
    else:
        approval_data = None
        deliverable.state = "DRAFT_UPLOADED"
        log_action = "AGENCY_REQUESTED_CHANGES"

    deliverable.updated_at = now_iso
    session.add(deliverable)
    session.add(
        AuditLog(
            id=f"log_{uuid.uuid4().hex[:8]}",
            deliverable_id=deliverable.id,
            actor_role="agency",
            action=log_action,
            details={
                "review_comment": payload.review_comment,
                "new_state": deliverable.state,
                "approval_hash": approval_data["approval_hash"] if approval_data else None,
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
