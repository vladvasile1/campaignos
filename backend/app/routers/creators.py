<<<<<<< HEAD
from __future__ import annotations
=======
from typing import Annotated
>>>>>>> 520db8c717f8cbcf8f4c6d22467b343972e3e99f

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

<<<<<<< HEAD
from app.models.db import Creator, CreatorPost, get_session
from app.models.schemas import (
    CreatorDetailResponse,
    CreatorListResponse,
    CreatorOut,
    CreatorPostOut,
)

router = APIRouter(prefix="/api/creators", tags=["creators"])


@router.get("", response_model=CreatorListResponse)
def list_creators(session: Session = Depends(get_session)) -> CreatorListResponse:
    creators = session.exec(select(Creator)).all()
    return CreatorListResponse(
        creators=[
            CreatorOut(
                id=c.id,
                handle=c.handle,
                name=c.name,
                is_oauth_live=c.is_oauth_live,
                profile_data=c.profile_data or {},
                created_at=c.created_at,
            )
            for c in creators
        ]
    )


@router.get("/{creator_id}", response_model=CreatorDetailResponse)
def get_creator(creator_id: str, session: Session = Depends(get_session)) -> CreatorDetailResponse:
    creator = session.get(Creator, creator_id)
    if creator is None:
        raise HTTPException(status_code=404, detail=f"Creatorul '{creator_id}' nu a fost găsit.")

    posts = session.exec(select(CreatorPost).where(CreatorPost.creator_id == creator_id)).all()
    return CreatorDetailResponse(
        creator=CreatorOut(
            id=creator.id,
            handle=creator.handle,
            name=creator.name,
            is_oauth_live=creator.is_oauth_live,
            profile_data=creator.profile_data or {},
            created_at=creator.created_at,
        ),
        posts=[
            CreatorPostOut(
                id=p.id,
                creator_id=p.creator_id,
                post_data=p.post_data or {},
            )
            for p in posts
        ],
    )
=======
from models.db import Creator, CreatorPost, get_session
from models.schemas import CreatorDetailResponse, CreatorsResponse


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
>>>>>>> 520db8c717f8cbcf8f4c6d22467b343972e3e99f
