from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from app.models.db import Creator, CreatorPost, get_session
from app.models.schemas import (
    CreatorAssignmentsResponse,
    CreatorDetailResponse,
    CreatorsResponse,
)
from app.services.creator_assignments import (
    list_creator_assignments,
)


router = APIRouter(
    prefix="/api/creators",
    tags=["creators"],
)

SessionDependency = Annotated[Session, Depends(get_session)]


@router.get("", response_model=CreatorsResponse)
def list_creators(session: SessionDependency):
    creators = session.exec(
        select(Creator).order_by(Creator.handle)
    ).all()

    return {"creators": creators}


@router.get("/{creator_id}", response_model=CreatorDetailResponse)
def get_creator(
    creator_id: str,
    session: SessionDependency,
):
    creator = session.get(Creator, creator_id)

    if creator is None:
        raise HTTPException(
            status_code=404,
            detail="Creator not found",
        )

    posts = session.exec(
        select(CreatorPost)
        .where(CreatorPost.creator_id == creator_id)
        .order_by(CreatorPost.id)
    ).all()

    return {
        "creator": creator,
        "posts": posts,
    }

@router.get(
    "/{creator_id}/assignments",
    response_model=CreatorAssignmentsResponse,
)
def get_creator_assignments(
    creator_id: str,
    session: SessionDependency,
):
    return list_creator_assignments(
        session,
        creator_id,
    )