import json
import os

from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


class MetaConfigError(RuntimeError):
    pass


class MetaApiError(RuntimeError):
    def __init__(self, stage, meta_code=None):
        super().__init__(stage)
        self.stage = stage
        self.meta_code = meta_code


def get_meta_settings():
    settings = {
        "app_id": os.getenv("META_APP_ID", "").strip(),
        "config_id": os.getenv("META_CONFIG_ID", "").strip(),
        "app_secret": os.getenv("META_APP_SECRET", "").strip(),
        "graph_version": os.getenv(
            "META_GRAPH_VERSION", "v27.0"
        ).strip(),
        "redirect_uri": os.getenv(
            "META_REDIRECT_URI", ""
        ).strip(),
    }

    required = (
        "app_id",
        "config_id",
        "app_secret",
        "redirect_uri",
    )

    if any(not settings[key] for key in required):
        raise MetaConfigError("Missing Meta configuration")

    return settings


def get_authorization_url(state):
    settings = get_meta_settings()

    params = {
        "client_id": settings["app_id"],
        "config_id": settings["config_id"],
        "display": "popup",
        "override_default_response_type": "true",
        "redirect_uri": settings["redirect_uri"],
        "response_type": "code",
        "state": state,
        "prompt": "login",
    }

    return (
        "https://www.facebook.com/dialog/oauth?"
        + urlencode(params)
    )


def get_meta_json(
    settings,
    path,
    stage,
    params=None,
    access_token=None,
    timeout=20,
):
    url = (
        "https://graph.facebook.com/"
        + settings["graph_version"]
        + "/"
        + path.lstrip("/")
    )

    if params:
        url += "?" + urlencode(params)

    headers = {"Accept": "application/json"}

    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"

    request = Request(url, headers=headers)

    try:
        with urlopen(request, timeout=timeout) as response:
            payload = json.load(response)

    except HTTPError as exc:
        try:
            error_payload = json.loads(exc.read())
        except (ValueError, OSError):
            error_payload = {}
        finally:
            exc.close()

        error_data = (
            error_payload.get("error")
            if isinstance(error_payload, dict)
            else None
        )

        meta_code = (
            error_data.get("code")
            if isinstance(error_data, dict)
            else None
        )

        raise MetaApiError(stage, meta_code) from None

    except (URLError, OSError, ValueError):
        raise MetaApiError(stage) from None

    if not isinstance(payload, dict):
        raise MetaApiError(stage)

    if payload.get("error"):
        error_data = payload["error"]

        meta_code = (
            error_data.get("code")
            if isinstance(error_data, dict)
            else None
        )

        raise MetaApiError(stage, meta_code)

    return payload


def import_instagram_session(code):
    settings = get_meta_settings()

    token_payload = get_meta_json(
        settings,
        "oauth/access_token",
        stage="exchange_code",
        params={
            "client_id": settings["app_id"],
            "client_secret": settings["app_secret"],
            "redirect_uri": settings["redirect_uri"],
            "code": code,
        },
    )

    access_token = token_payload.get("access_token")

    if not isinstance(access_token, str) or not access_token:
        raise MetaApiError("missing_access_token")

    accounts = []
    after = None
    seen_cursors = set()

    while True:
        params = {
            "fields": "id,username",
            "limit": 50,
        }

        if after:
            params["after"] = after

        payload = get_meta_json(
            settings,
            "me/assigned_instagram_accounts",
            stage="assigned_accounts",
            params=params,
            access_token=access_token,
        )

        page_accounts = payload.get("data")

        if not isinstance(page_accounts, list):
            raise MetaApiError("invalid_accounts_response")

        accounts.extend(page_accounts)

        paging = payload.get("paging") or {}

        if not paging.get("next"):
            break

        after = (paging.get("cursors") or {}).get("after")

        if not after or after in seen_cursors:
            raise MetaApiError("invalid_accounts_pagination")

        seen_cursors.add(after)

    profiles = []
    seen_accounts = set()

    for account in accounts:
        if not isinstance(account, dict):
            raise MetaApiError("invalid_account")

        account_id = str(account.get("id") or "")

        if not account_id.isdigit():
            raise MetaApiError("invalid_account_id")

        if account_id in seen_accounts:
            continue

        seen_accounts.add(account_id)

        profile = get_meta_json(
            settings,
            account_id,
            stage="read_profile",
            params={
                "fields": (
                    "id,username,name,biography,followers_count"
                ),
            },
            access_token=access_token,
        )

        if not profile.get("username"):
            raise MetaApiError("missing_username")

        profile["id"] = account_id
        profiles.append(profile)

    return (
        sorted(profiles, key=lambda profile: profile["id"]),
        access_token,
    )

def import_instagram_profiles(code):
    profiles, _ = import_instagram_session(code)
    return profiles


def meta_count(value):
    if (
        isinstance(value, int)
        and not isinstance(value, bool)
        and value >= 0
    ):
        return value

    return None


def read_insight_value(metric):
    total = metric.get("total_value")

    if isinstance(total, dict):
        value = meta_count(total.get("value"))

        if value is not None:
            return value

    values = metric.get("values")

    if isinstance(values, list) and len(values) == 1:
        item = values[0]

        if isinstance(item, dict):
            return meta_count(item.get("value"))

    return None


def read_instagram_snapshot(account_id, access_token):
    """
    Returnează:
    - posts: date conforme cu creator_posts;
    - video_assets: URL-uri temporare pentru procesarea internă;
    - warnings: informații despre date indisponibile.

    Tokenul și URL-urile media nu se includ în post_data.
    """
    account_id = str(account_id)

    if not account_id.isdigit():
        raise MetaApiError("invalid_account_id")

    settings = get_meta_settings()
    warnings = set()
    media = []
    seen_ids = set()
    seen_cursors = set()
    after = None

    fields = (
        "id,media_type,media_url,permalink,caption,"
        "timestamp,like_count,comments_count"
    )

    # Cel mult 20 de postări, cu paginare limitată.
    for _ in range(5):
        params = {
            "fields": fields,
            "limit": 20 - len(media),
        }

        if after:
            params["after"] = after

        try:
            payload = get_meta_json(
                settings,
                f"{account_id}/media",
                stage="read_media",
                params=params,
                access_token=access_token,
                timeout=10,
            )
        except MetaApiError as exc:
            if exc.meta_code != 100:
                raise

            # Unele configurații pot respinge câmpuri suplimentare.
            fields = (
                "id,media_type,media_url,permalink,"
                "caption,timestamp"
            )
            params["fields"] = fields

            payload = get_meta_json(
                settings,
                f"{account_id}/media",
                stage="read_media_basic",
                params=params,
                access_token=access_token,
                timeout=10,
            )

            warnings.add(
                "Lista postărilor a fost preluată "
                "cu un set redus de câmpuri."
            )

        items = payload.get("data")

        if not isinstance(items, list):
            raise MetaApiError("invalid_media_response")

        for item in items:
            if not isinstance(item, dict):
                continue

            media_id = str(item.get("id") or "")

            if not media_id.isdigit() or media_id in seen_ids:
                continue

            seen_ids.add(media_id)
            media.append(item)

            if len(media) == 20:
                break

        if len(media) == 20:
            break

        paging = payload.get("paging") or {}

        if not paging.get("next"):
            break

        after = (paging.get("cursors") or {}).get("after")

        if not after or after in seen_cursors:
            raise MetaApiError("invalid_media_pagination")

        seen_cursors.add(after)
    else:
        warnings.add(
            "Importul s-a oprit la limita de paginare."
        )

    posts = []
    video_assets = []
    insights_enabled = True
    comments_enabled = True

    for item in media:
        media_id = str(item["id"])
        post_id = f"ig_post_{media_id}"

        post_data = {
            "permalink": item.get("permalink") or "",
            "media_type": item.get("media_type") or "",
            "posted_at": item.get("timestamp") or "",
            "caption": item.get("caption") or "",
            "audio_track": "",
            "views": None,
            "likes": meta_count(item.get("like_count")),
            "comments_count": meta_count(
                item.get("comments_count")
            ),
            "shares": None,
            "sample_comments": [],
        }

        if insights_enabled:
            try:
                payload = get_meta_json(
                    settings,
                    f"{media_id}/insights",
                    stage="read_media_insights",
                    params={
                        "metric": "views,likes,comments,shares",
                    },
                    access_token=access_token,
                    timeout=10,
                )

                metrics = payload.get("data")

                if not isinstance(metrics, list):
                    raise MetaApiError(
                        "invalid_insights_response"
                    )

                for metric in metrics:
                    if not isinstance(metric, dict):
                        continue

                    target = {
                        "views": "views",
                        "likes": "likes",
                        "comments": "comments_count",
                        "shares": "shares",
                    }.get(metric.get("name"))

                    value = read_insight_value(metric)

                    if target and value is not None:
                        post_data[target] = value

                if not metrics:
                    warnings.add(
                        "Unele statistici Meta "
                        "nu sunt încă disponibile."
                    )

            except MetaApiError as exc:
                warnings.add(
                    "Statistici indisponibile: "
                    f"{exc.stage}, cod Meta {exc.meta_code}."
                )

                if exc.meta_code in (10, 200, 190, 4, 17, 613):
                    insights_enabled = False

                if exc.meta_code in (190, 4, 17, 613):
                    comments_enabled = False

        if comments_enabled:
            try:
                payload = get_meta_json(
                    settings,
                    f"{media_id}/comments",
                    stage="read_media_comments",
                    params={
                        "fields": "text,like_count",
                        "limit": 5,
                    },
                    access_token=access_token,
                    timeout=10,
                )

                comments = payload.get("data")

                if not isinstance(comments, list):
                    raise MetaApiError(
                        "invalid_comments_response"
                    )

                for comment in comments[:5]:
                    if not isinstance(comment, dict):
                        continue

                    text = comment.get("text")

                    if isinstance(text, str) and text.strip():
                        post_data["sample_comments"].append({
                            "text": text.strip()[:2000],
                            "likes": meta_count(
                                comment.get("like_count")
                            ),
                        })

            except MetaApiError as exc:
                warnings.add(
                    "Comentarii indisponibile: "
                    f"{exc.stage}, cod Meta {exc.meta_code}."
                )

                if exc.meta_code in (10, 200, 190, 4, 17, 613):
                    comments_enabled = False

                if exc.meta_code in (190, 4, 17, 613):
                    insights_enabled = False

        posts.append({
            "id": post_id,
            "post_data": post_data,
        })

        if post_data["media_type"] == "VIDEO":
            video_assets.append({
                "post_id": post_id,
                "media_url": item.get("media_url"),
            })

    return {
        "posts": posts,
        "video_assets": video_assets,
        "warnings": sorted(warnings),
    }