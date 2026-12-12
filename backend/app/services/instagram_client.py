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
        with urlopen(request, timeout=20) as response:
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


def import_instagram_profiles(code):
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

    return sorted(profiles, key=lambda profile: profile["id"])