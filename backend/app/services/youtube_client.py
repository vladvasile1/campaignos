from __future__ import annotations

import logging
import os
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, urlparse

import httpx

logger = logging.getLogger(__name__)

YOUTUBE_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
YOUTUBE_COMMENTS_URL = "https://www.googleapis.com/youtube/v3/commentThreads"

_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_ISO_DURATION_RE = re.compile(
    r"^PT(?:(?P<hours>\d+)H)?(?:(?P<minutes>\d+)M)?(?:(?P<seconds>\d+)S)?$"
)


class YouTubeClientError(RuntimeError):
    """Raised when YouTube URL validation or Data API v3 fetch fails."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _utc_now_iso() -> str:
    return (
        datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def extract_youtube_video_id(raw_url: str) -> tuple[str, str]:
    """
    Parse a YouTube / YouTube Shorts URL and return `(video_id, platform)`.
    Supports:
      - https://www.youtube.com/shorts/<id>
      - https://youtube.com/shorts/<id>?feature=share
      - https://youtu.be/<id>
      - https://www.youtube.com/watch?v=<id>
      - https://m.youtube.com/watch?v=<id>
      - https://www.youtube.com/embed/<id>
    """
    cleaned = (raw_url or "").strip()
    if not cleaned:
        raise YouTubeClientError("Te rog introdu un link YouTube valid.", status_code=400)

    if not cleaned.startswith(("http://", "https://")):
        cleaned = f"https://{cleaned}"

    parsed = urlparse(cleaned)
    host = (parsed.netloc or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if host.startswith("m."):
        host = host[2:]

    path_parts = [part for part in (parsed.path or "").split("/") if part]
    video_id: Optional[str] = None
    platform = "youtube"

    if host == "youtu.be" and path_parts:
        video_id = path_parts[0]
    elif host in {"youtube.com", "youtube-nocookie.com"}:
        if path_parts and path_parts[0] == "shorts" and len(path_parts) >= 2:
            video_id = path_parts[1]
            platform = "youtube_shorts"
        elif path_parts and path_parts[0] in {"embed", "v", "live"} and len(path_parts) >= 2:
            video_id = path_parts[1]
        elif path_parts and path_parts[0] == "watch":
            qs = parse_qs(parsed.query)
            values = qs.get("v") or []
            if values:
                video_id = values[0]

    if not video_id or not _VIDEO_ID_RE.match(video_id):
        raise YouTubeClientError(
            "Link-ul nu pare a fi un URL valid de YouTube / YouTube Shorts "
            "(ex: https://www.youtube.com/shorts/XXXXXXXXXXX).",
            status_code=400,
        )

    return video_id, platform


def parse_iso8601_duration(duration: Optional[str]) -> Optional[int]:
    if not duration:
        return None
    match = _ISO_DURATION_RE.match(duration.strip())
    if not match:
        return None
    hours = int(match.group("hours") or 0)
    minutes = int(match.group("minutes") or 0)
    seconds = int(match.group("seconds") or 0)
    return hours * 3600 + minutes * 60 + seconds


def _to_int(value: Any) -> Optional[int]:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _compute_engagement_rate(
    views: Optional[int],
    likes: Optional[int],
    comments_count: Optional[int],
) -> Optional[float]:
    if views is None or views <= 0:
        return None
    interactions = 0
    has_any = False
    if likes is not None:
        interactions += likes
        has_any = True
    if comments_count is not None:
        interactions += comments_count
        has_any = True
    if not has_any:
        return None
    return round((interactions / views) * 100.0, 2)


def _fetch_top_comments(
    client: httpx.Client,
    video_id: str,
    api_key: str,
    max_results: int = 8,
) -> List[Dict[str, Any]]:
    try:
        resp = client.get(
            YOUTUBE_COMMENTS_URL,
            params={
                "part": "snippet",
                "videoId": video_id,
                "maxResults": max_results,
                "order": "relevance",
                "textFormat": "plainText",
                "key": api_key,
            },
        )
        if resp.status_code != 200:
            return []
        data = resp.json()
        comments: List[Dict[str, Any]] = []
        for item in data.get("items") or []:
            top = ((item.get("snippet") or {}).get("topLevelComment") or {}).get("snippet") or {}
            text = (top.get("textDisplay") or top.get("textOriginal") or "").strip()
            if not text:
                continue
            comments.append(
                {
                    "author": top.get("authorDisplayName") or "",
                    "text": text,
                    "likes": _to_int(top.get("likeCount")),
                    "published_at": top.get("publishedAt") or "",
                }
            )
        return comments
    except Exception as exc:
        logger.debug("Could not fetch YouTube comments for %s: %s", video_id, exc)
        return []


def fetch_youtube_video_details(
    live_url: str,
    *,
    include_comments: bool = True,
) -> Dict[str, Any]:
    """
    Fetch live metadata, statistics, and (optionally) top comments from YouTube Data API v3.
    Works for both `public` and `unlisted` videos (including YouTube Shorts).
    """
    video_id, platform = extract_youtube_video_id(live_url)

    api_key = os.getenv("YOUTUBE_API_KEY", "").strip()
    if not api_key:
        raise YouTubeClientError(
            "YOUTUBE_API_KEY nu este configurat în backend/app/.env. "
            "Adaugă cheia YouTube Data API v3 pentru a prelua datele și statisticile live.",
            status_code=503,
        )

    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                YOUTUBE_VIDEOS_URL,
                params={
                    "part": "snippet,statistics,contentDetails,status",
                    "id": video_id,
                    "key": api_key,
                },
            )
            if resp.status_code != 200:
                detail = ""
                try:
                    err_json = resp.json()
                    detail = (err_json.get("error") or {}).get("message") or ""
                except Exception:
                    detail = resp.text[:200]
                raise YouTubeClientError(
                    f"YouTube Data API v3 a returnat HTTP {resp.status_code}"
                    + (f": {detail}" if detail else "."),
                    status_code=502,
                )

            payload = resp.json()
            items = payload.get("items") or []
            if not items:
                raise YouTubeClientError(
                    "Videoclipul YouTube nu a fost găsit sau este setat pe Privat (Private). "
                    "Asigură-te că este Public sau Nelitat (Unlisted).",
                    status_code=404,
                )

            video = items[0]
            snippet = video.get("snippet") or {}
            statistics = video.get("statistics") or {}
            content_details = video.get("contentDetails") or {}
            status_info = video.get("status") or {}

            privacy_status = (status_info.get("privacyStatus") or "unknown").lower()
            if privacy_status == "private":
                raise YouTubeClientError(
                    "Videoclipul este Privat (Private). Setează-l pe Unlisted (accesibil prin link) sau Public.",
                    status_code=400,
                )

            duration_iso = content_details.get("duration") or ""
            duration_seconds = parse_iso8601_duration(duration_iso)
            if duration_seconds is not None and duration_seconds <= 60:
                platform = "youtube_shorts"

            thumbnails = snippet.get("thumbnails") or {}
            thumbnail_url = (
                (thumbnails.get("high") or {}).get("url")
                or (thumbnails.get("medium") or {}).get("url")
                or (thumbnails.get("default") or {}).get("url")
                or ""
            )

            views = _to_int(statistics.get("viewCount"))
            likes = _to_int(statistics.get("likeCount"))
            comments_count = _to_int(statistics.get("commentCount"))
            engagement_rate = _compute_engagement_rate(views, likes, comments_count)

            top_comments: List[Dict[str, Any]] = []
            if include_comments:
                top_comments = _fetch_top_comments(client, video_id, api_key)

            fetched_at = _utc_now_iso()
            normalized_url = (
                f"https://www.youtube.com/shorts/{video_id}"
                if platform == "youtube_shorts"
                else f"https://www.youtube.com/watch?v={video_id}"
            )

            metadata = {
                "video_id": video_id,
                "platform": platform,
                "title": snippet.get("title") or "",
                "description": snippet.get("description") or "",
                "channel_title": snippet.get("channelTitle") or "",
                "published_at": snippet.get("publishedAt") or "",
                "privacy_status": privacy_status,
                "duration_iso": duration_iso,
                "duration_seconds": duration_seconds,
                "thumbnail_url": thumbnail_url,
                "tags": list(snippet.get("tags") or []),
                "top_comments": top_comments,
            }

            stats = {
                "video_id": video_id,
                "platform": platform,
                "title": metadata["title"],
                "channel_title": metadata["channel_title"],
                "views": views,
                "likes": likes,
                "comments_count": comments_count,
                "engagement_rate": engagement_rate,
                "duration_seconds": duration_seconds,
                "published_at": metadata["published_at"],
                "privacy_status": privacy_status,
                "fetched_at": fetched_at,
            }

            return {
                "video_id": video_id,
                "platform": platform,
                "live_url": normalized_url,
                "metadata": metadata,
                "stats": stats,
            }
    except YouTubeClientError:
        raise
    except httpx.HTTPError as exc:
        raise YouTubeClientError(
            f"Nu s-a putut contacta YouTube Data API v3: {exc}",
            status_code=502,
        ) from exc
