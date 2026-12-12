import logging
import tempfile
import time

from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import (
    HTTPRedirectHandler,
    ProxyHandler,
    Request,
    build_opener,
)

from sqlalchemy import delete, update
from sqlmodel import Session, select

from agents.creator_enricher import enrich_creator

from app.models.db import (
    Creator,
    CreatorPost,
    engine,
    utc_now_iso,
)
from app.services.creator_media import (
    CreatorMediaError,
    MAX_VIDEO_BYTES,
    prepare_video_sample,
)
from app.services.instagram_client import (
    MetaApiError,
    read_instagram_snapshot,
)
from app.services.metrics_calc import calculate_creator_metrics


logger = logging.getLogger(__name__)


def new_profiling_state(run_id):
    return {
        "run_id": run_id,
        "status": "pending",
        "updated_at": utc_now_iso(),
        "posts_count": 0,
        "videos_analyzed": 0,
        "transcripts_count": 0,
        "warnings": [],
    }


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def validate_media_url(url):
    if not isinstance(url, str):
        raise CreatorMediaError("Meta nu a furnizat un URL video.")

    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        port = parts.port
    except ValueError:
        raise CreatorMediaError("URL video invalid.") from None

    domains = ("cdninstagram.com", "fbcdn.net", "fbsbx.com")

    allowed_host = any(
        host == domain or host.endswith("." + domain)
        for domain in domains
    )

    if (
        parts.scheme != "https"
        or not allowed_host
        or port not in (None, 443)
        or parts.username is not None
        or parts.password is not None
    ):
        raise CreatorMediaError(
            "URL-ul video nu aparține unui domeniu CDN Meta acceptat."
        )


def download_video(url, destination):
    opener = build_opener(
        ProxyHandler({}),
        NoRedirect(),
    )
    started = time.monotonic()

    for _ in range(4):
        validate_media_url(url)

        request = Request(
            url,
            headers={"User-Agent": "CampaignOS/1.0"},
        )

        try:
            with opener.open(request, timeout=10) as response:
                total = 0

                with destination.open("wb") as output:
                    while True:
                        if time.monotonic() - started > 60:
                            raise CreatorMediaError(
                                "Descărcarea video a depășit limita de timp."
                            )

                        chunk = response.read(64 * 1024)

                        if not chunk:
                            break

                        total += len(chunk)

                        if total > MAX_VIDEO_BYTES:
                            raise CreatorMediaError(
                                "Clipul depășește limita de 50 MiB."
                            )

                        output.write(chunk)

                if total == 0:
                    raise CreatorMediaError(
                        "Fișierul video descărcat este gol."
                    )

                return

        except HTTPError as exc:
            code = exc.code
            location = exc.headers.get("Location")
            exc.close()

            if code in (301, 302, 303, 307, 308) and location:
                url = urljoin(url, location)
                continue

            raise CreatorMediaError(
                f"Descărcarea video a fost respinsă: HTTP {code}."
            ) from None

        except (OSError, ValueError):
            raise CreatorMediaError(
                "Descărcarea videoclipului a eșuat."
            ) from None

    raise CreatorMediaError(
        "Descărcarea video are prea multe redirecționări."
    )


def save_profiling(
    creator_id,
    state,
    profile_updates=None,
    posts=None,
):
    """
    Salvează numai dacă run_id este încă cel al asocierii curente.
    Postările și profilul se actualizează în aceeași tranzacție.
    """
    with Session(engine) as session:
        creator = session.get(Creator, creator_id)

        if creator is None:
            return False

        previous = dict(creator.profile_data or {})
        current_run = (previous.get("profiling") or {}).get("run_id")

        if current_run != state["run_id"]:
            return False

        state["updated_at"] = utc_now_iso()

        profile_data = {
            **previous,
            **(profile_updates or {}),
            "profiling": dict(state),
        }

        statement = (
            update(Creator)
            .where(
                Creator.id == creator_id,
                Creator.profile_data["profiling"]["run_id"]
                .as_string() == state["run_id"],
            )
            .values(profile_data=profile_data)
            .execution_options(synchronize_session=False)
        )

        result = session.execute(statement)

        if result.rowcount != 1:
            session.rollback()
            return False

        if posts is not None:
            session.execute(
                delete(CreatorPost).where(
                    CreatorPost.creator_id == creator_id
                )
            )

            session.add_all([
                CreatorPost(
                    id=post["id"],
                    creator_id=creator_id,
                    post_data=post["post_data"],
                )
                for post in posts
            ])

        session.commit()
        return True


def profile_instagram_creator(
    creator_id,
    account_id,
    access_token,
    run_id,
):
    state = new_profiling_state(run_id)
    state["status"] = "running"
    warnings = set()
    started = time.monotonic()

    try:
        if not save_profiling(creator_id, state):
            return

        snapshot = read_instagram_snapshot(
            account_id,
            access_token,
        )

        posts = snapshot["posts"]
        warnings.update(snapshot["warnings"])

        state["posts_count"] = len(posts)
        state["warnings"] = sorted(warnings)[:20]

        if not save_profiling(
            creator_id,
            state,
            profile_updates=calculate_creator_metrics(posts),
            posts=posts,
        ):
            return

        with Session(engine) as session:
            creator = session.get(Creator, creator_id)

            if creator is None:
                return

            profile_data = dict(creator.profile_data or {})

        if not posts:
            warnings.add(
                "Meta nu a returnat postări pentru acest cont."
            )

        if not snapshot["video_assets"]:
            warnings.add(
                "Eșantionul nu conține videoclipuri; "
                "profilarea folosește textele disponibile."
            )

        samples = []

        for asset in snapshot["video_assets"]:
            if len(samples) >= 5:
                break

            if time.monotonic() - started > 300:
                warnings.add(
                    "Prelucrarea altor videoclipuri s-a oprit "
                    "la limita de timp a rulării."
                )
                break

            if not asset.get("media_url"):
                warnings.add(
                    "Meta nu a furnizat acces direct "
                    "la unele videoclipuri."
                )
                continue

            try:
                with tempfile.TemporaryDirectory(
                    prefix="campaignos_creator_"
                ) as directory:
                    video_path = Path(directory) / "video.mp4"

                    download_video(
                        asset["media_url"],
                        video_path,
                    )

                    sample = prepare_video_sample(
                        video_path,
                        asset["post_id"],
                    )

                samples.append(sample)

                if sample["transcription_status"] not in (
                    "completed",
                    "no_audio",
                ):
                    warnings.add(
                        "Transcriere indisponibilă pentru unele clipuri: "
                        + sample["transcription_status"]
                    )

            except CreatorMediaError as exc:
                warnings.add(str(exc))

            state["warnings"] = sorted(warnings)[:20]

            if not save_profiling(creator_id, state):
                return

        if not profile_data.get("bio") and not posts:
            state["status"] = "failed"
            warnings.add(
                "Nu există biografie sau postări "
                "disponibile pentru profilare."
            )
            state["warnings"] = sorted(warnings)[:20]
            save_profiling(creator_id, state)
            return

        enrichment = enrich_creator(
            profile_data=profile_data,
            posts=posts,
            video_samples=samples,
        )

        semantic_updates = {
            key: enrichment[key]
            for key in (
                "category",
                "tone_of_voice",
                "brand_fit_tags",
            )
        }

        state["videos_analyzed"] = len(samples)
        state["transcripts_count"] = sum(
            bool(sample.get("transcript"))
            for sample in samples
        )
        state["warnings"] = sorted(warnings)[:20]
        state["status"] = "partial" if warnings else "completed"

        save_profiling(
            creator_id,
            state,
            profile_updates=semantic_updates,
        )

    except Exception as exc:
        logger.warning(
            "Creator profiling failed: creator_id=%s error_type=%s",
            creator_id,
            type(exc).__name__,
        )

        if isinstance(exc, MetaApiError):
            warnings.add(
                f"Preluarea Meta a eșuat la {exc.stage}; "
                f"cod Meta {exc.meta_code}."
            )
        else:
            warnings.add(
                "Profilarea nu a putut fi finalizată: "
                f"{type(exc).__name__}."
            )

        state["status"] = "failed"
        state["warnings"] = sorted(warnings)[:20]

        try:
            save_profiling(creator_id, state)
        except Exception:
            logger.warning(
                "Could not save profiling failure: creator_id=%s",
                creator_id,
            )


def recover_interrupted_profiles():
    """
    Folosit la pornirea backendului unic din configurația MVP.
    Rulările întrerupte se reiau prin asocierea contului.
    """
    with Session(engine) as session:
        creators = session.exec(select(Creator)).all()

        for creator in creators:
            profile_data = dict(creator.profile_data or {})
            state = dict(profile_data.get("profiling") or {})

            if state.get("status") not in ("pending", "running"):
                continue

            state["status"] = "failed"
            state["updated_at"] = utc_now_iso()
            state["warnings"] = [
                "Analiza a fost întreruptă de repornirea aplicației. "
                "Reasociază contul pentru reluare."
            ]

            creator.profile_data = {
                **profile_data,
                "profiling": state,
            }
            session.add(creator)

        session.commit()