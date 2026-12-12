import logging
import secrets

from html import escape
from typing import Annotated
from urllib.parse import urlencode

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session

from app.models.db import Creator, get_session
from app.services.instagram_client import (
    MetaApiError,
    MetaConfigError,
    get_authorization_url,
    import_instagram_session,
)
from app.services.creator_profiling import (
    new_profiling_state,
    profile_instagram_creator,
)


router = APIRouter(
    prefix="/api/auth/instagram",
    tags=["instagram"],
)

logger = logging.getLogger(__name__)

SessionDependency = Annotated[Session, Depends(get_session)]

STATE_COOKIE = "__Host-campaignos_instagram_state"
CREATOR_PAGE = (
    "https://app.w-digitalsolutions.ro/dashboard/creator"
)


def clear_state(response):
    response.delete_cookie(
        STATE_COOKIE,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )

    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"

    return response


def error_response(message, status_code=400):
    content = f"""<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Asociere Instagram — CampaignOS</title>
</head>
<body style="background:#080d19;color:#e2e8f0;
             font-family:Arial,sans-serif;padding:40px;">
  <main style="max-width:640px;margin:auto;">
    <h1>Asociere Instagram</h1>
    <p style="line-height:1.6;">{escape(message)}</p>
    <a href="{CREATOR_PAGE}" style="color:#c4b5fd;">
      Înapoi la profilul creatorului
    </a>
  </main>
</body>
</html>"""

    return clear_state(
        HTMLResponse(content, status_code=status_code)
    )


@router.get("/login")
def instagram_login():
    state = secrets.token_urlsafe(32)

    try:
        authorization_url = get_authorization_url(state)
    except MetaConfigError:
        return error_response(
            "Conectarea Instagram nu este încă configurată "
            "complet pe server.",
            status_code=503,
        )

    response = RedirectResponse(
        authorization_url,
        status_code=302,
    )

    response.set_cookie(
        STATE_COOKIE,
        state,
        max_age=600,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )

    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"

    return response


@router.get("/callback")
def instagram_callback(
    request: Request,
    background_tasks: BackgroundTasks,
    session: SessionDependency,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
):
    expected_state = request.cookies.get(STATE_COOKIE)

    valid_state = (
        bool(state)
        and bool(expected_state)
        and secrets.compare_digest(
            state.encode("utf-8"),
            expected_state.encode("utf-8"),
        )
    )

    if not valid_state:
        return error_response(
            "Sesiunea de conectare a expirat sau nu este validă. "
            "Reia asocierea din aplicație."
        )

    if error:
        return error_response("Asocierea Instagram a fost anulată.")

    if not code:
        return error_response(
            "Meta nu a returnat codul de autorizare. "
            "Reia asocierea din aplicație."
        )

    try:
        profiles, access_token = import_instagram_session(code)

    except MetaConfigError:
        return error_response(
            "Configurația Meta de pe server este incompletă.",
            status_code=503,
        )

    except MetaApiError as exc:
        logger.warning(
            "Meta OAuth failed: stage=%s meta_code=%s",
            exc.stage,
            exc.meta_code,
        )

        return error_response(
            "Nu am putut prelua profilul de la Meta. "
            "Verifică accesul contului la aplicație și reia asocierea.",
            status_code=502,
        )

    if not profiles:
        return error_response(
            "Meta nu a returnat niciun cont Instagram pentru "
            "această asociere. Reia conectarea și selectează "
            "contul Instagram pe care vrei să îl asociezi."
        )

    creator_ids = []
    profiling_jobs = []

    try:
        for profile in profiles:
            creator_id = f"cr_ig_{profile['id']}"
            run_id = secrets.token_hex(16)
            creator = session.get(Creator, creator_id)

            defaults = {
                "platform": "instagram",
                "bio": None,
                "followers": None,
                "avg_views": None,
                "avg_likes": None,
                "avg_comments": None,
                "avg_shares": None,
                "engagement_rate": None,
                "category": None,
                "audience": None,
                "tone_of_voice": None,
                "brand_fit_tags": [],
                "rate_card_eur": None,
            }

            previous_data = (
                dict(creator.profile_data or {})
                if creator
                else {}
            )

            followers = profile.get("followers_count")

            if (
                not isinstance(followers, int)
                or isinstance(followers, bool)
                or followers < 0
            ):
                followers = None

            profile_data = {
                **defaults,
                **previous_data,
                "platform": "instagram",
                "bio": profile.get("biography"),
                "followers": followers,
                "profiling": new_profiling_state(run_id),
            }

            username = str(profile["username"]).lstrip("@")
            name = profile.get("name") or username

            if creator is None:
                creator = Creator(
                    id=creator_id,
                    handle=f"@{username}",
                    name=name,
                    is_oauth_live=True,
                    profile_data=profile_data,
                )
            else:
                creator.handle = f"@{username}"
                creator.name = name
                creator.is_oauth_live = True
                creator.profile_data = profile_data

            session.add(creator)
            creator_ids.append(creator_id)
            profiling_jobs.append((
                creator_id,
                profile["id"],
                run_id,
            ))

        session.commit()

    except SQLAlchemyError:
        session.rollback()
        logger.exception("Could not save Instagram profiles")

        return error_response(
            "Profilul nu a putut fi salvat. "
            "Reia asocierea din aplicație.",
            status_code=500,
        )
    for creator_id, account_id, run_id in profiling_jobs:
        background_tasks.add_task(
            profile_instagram_creator,
            creator_id,
            account_id,
            access_token,
            run_id,
        )

    query = urlencode({
        "oauth_status": "connected",
        "creator_id": creator_ids[0],
    })

    return clear_state(
        RedirectResponse(
            f"{CREATOR_PAGE}?{query}",
            status_code=302,
            background=background_tasks,
        )
    )