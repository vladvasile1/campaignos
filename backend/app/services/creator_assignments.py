from uuid import uuid4

from fastapi import HTTPException
from pydantic import ValidationError
from sqlmodel import select

from agents.creator_matcher import filter_stage_1_deterministic
from app.models.db import (
    AuditLog,
    Campaign,
    Creator,
    Deliverable,
    utc_now_iso,
)
from app.models.schemas import CreatorBrief


def brief_is_sent(deliverable):
    data = deliverable.assignment_data or {}
    sent_at = data.get("brief_sent_at")

    return (
        data.get("creator_selected") is True
        and isinstance(sent_at, str)
        and bool(sent_at.strip())
    )


def assignment_data_for(deliverable, creator=None):
    data = dict(deliverable.assignment_data or {})
    data.setdefault("creator_selected", False)
    data.setdefault("brief_sent_at", None)

    data["creator_is_oauth_live"] = (
        bool(creator.is_oauth_live)
        if creator is not None
        else None
    )

    return data


def _valid_fee(value):
    return (
        isinstance(value, int)
        and not isinstance(value, bool)
        and value >= 0
    )


def send_creator_brief(session, deliverable_id, fee_eur=None):
    try:
        # Prima operatie SQL a cererii serializeaza acceptarile.
        session.connection().exec_driver_sql("BEGIN IMMEDIATE")

        deliverable = session.get(Deliverable, deliverable_id)

        if deliverable is None:
            raise HTTPException(404, "Livrabilul nu exista.")

        campaign = session.get(Campaign, deliverable.campaign_id)
        creator = session.get(Creator, deliverable.creator_id)

        if campaign is None or creator is None:
            raise HTTPException(
                404, "Campania sau creatorul nu exista."
            )

        data = dict(deliverable.assignment_data or {})

        if brief_is_sent(deliverable):
            if (
                fee_eur is not None
                and fee_eur != data.get("fee_eur")
            ):
                raise HTTPException(
                    409,
                    "Onorariul unui brief trimis "
                    "nu poate fi modificat.",
                )

            session.commit()
            session.refresh(deliverable)
            return deliverable

        if campaign.status == "COMPLETED":
            raise HTTPException(409, "Campania este incheiata.")

        fee = (
            fee_eur
            if fee_eur is not None
            else data.get("fee_eur")
        )

        if not _valid_fee(fee):
            raise HTTPException(
                400,
                "Confirma onorariul in EUR intregi; "
                "0 este permis.",
            )

        try:
            snapshot = CreatorBrief.model_validate(
                campaign.creator_brief or {}
            ).model_dump()
        except ValidationError:
            raise HTTPException(
                409, "Campania nu are un brief video valid."
            ) from None

        if not snapshot["execution_summary"].strip():
            raise HTTPException(409, "Brief-ul video este gol.")

        candidate = {
            "id": creator.id,
            "profile_data": {
                **(creator.profile_data or {}),
                "rate_card_eur": fee,
            },
        }

        eligible, _ = filter_stage_1_deterministic(
            [candidate],
            campaign.agency_brief or {},
            campaign.budget_eur,
        )

        if not eligible:
            raise HTTPException(
                409,
                "Creatorul nu indeplineste pragurile campaniei "
                "sau onorariul depaseste bugetul.",
            )

        reserved = 0

        others = session.exec(
            select(Deliverable).where(
                Deliverable.campaign_id == campaign.id,
                Deliverable.id != deliverable.id,
            )
        ).all()

        for other in others:
            if not brief_is_sent(other):
                continue

            other_fee = (
                other.assignment_data or {}
            ).get("fee_eur")

            if not _valid_fee(other_fee):
                raise HTTPException(
                    409,
                    "Un brief trimis are un onorariu invalid.",
                )

            reserved += other_fee

        if reserved + fee > campaign.budget_eur:
            raise HTTPException(
                409,
                "Buget insuficient. Disponibil: "
                f"{max(0, campaign.budget_eur - reserved)} EUR.",
            )

        now = utc_now_iso()

        deliverable.assignment_data = {
            **data,
            "fee_eur": fee,
            "creator_is_oauth_live": bool(creator.is_oauth_live),
            "creator_selected": True,
            "brief_sent_at": now,
            "creator_brief_snapshot": snapshot,
        }
        deliverable.updated_at = now

        session.add(deliverable)

        session.add(AuditLog(
            id=f"log_{uuid4().hex}",
            deliverable_id=deliverable.id,
            actor_role="agency",
            action="CREATOR_SELECTED_BRIEF_SENT",
            details={
                "campaign_id": campaign.id,
                "creator_id": creator.id,
                "fee_eur": fee,
            },
            created_at=now,
        ))

        session.commit()
        session.refresh(deliverable)
        return deliverable

    except Exception:
        session.rollback()
        raise


def list_creator_assignments(session, creator_id):
    creator = session.get(Creator, creator_id)

    if creator is None:
        raise HTTPException(404, "Creatorul nu exista.")

    deliveries = session.exec(
        select(Deliverable)
        .where(Deliverable.creator_id == creator_id)
        .order_by(Deliverable.updated_at.desc())
    ).all()

    assignments = []

    for deliverable in deliveries:
        if not brief_is_sent(deliverable):
            continue

        campaign = session.get(
            Campaign, deliverable.campaign_id
        )

        if campaign is None:
            continue

        data = assignment_data_for(deliverable, creator)
        snapshot = data.get("creator_brief_snapshot")

        if not isinstance(snapshot, dict):
            snapshot = campaign.creator_brief or {}

        assignments.append({
            "campaign": {
                "id": campaign.id,
                "slug": campaign.slug,
                "brand_name": campaign.brand_name,
                "title": campaign.title,
                "deadline_date": campaign.deadline_date,
                "creator_brief": snapshot,
            },
            "deliverable": {
                "id": deliverable.id,
                "campaign_id": deliverable.campaign_id,
                "creator_id": deliverable.creator_id,
                "creator_name": creator.name,
                "creator_handle": creator.handle,
                "state": deliverable.state,
                "assignment_data": data,
                "submission_data": deliverable.submission_data,
                "audit_result": deliverable.audit_result,
                "approval_data": deliverable.approval_data,
                "updated_at": deliverable.updated_at,
            },
        })

    return {"assignments": assignments}