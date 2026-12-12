from __future__ import annotations

import json
import logging
import mimetypes
import os
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

# Support both host layout (<root>/agents, <root>/backend/app) and Docker (/agents, /app)
_THIS_FILE = Path(__file__).resolve()
_PARENT_DIR = _THIS_FILE.parents[1]
for _candidate in (
    str(_PARENT_DIR),
    str(_PARENT_DIR / "backend"),
    str(_PARENT_DIR / "backend" / "app"),
    "/app",
):
    if Path(_candidate).exists() and _candidate not in sys.path:
        sys.path.insert(0, _candidate)

for _env_path in (
    _PARENT_DIR / "backend" / "app" / ".env",
    _PARENT_DIR / "backend" / ".env",
    Path("/app/.env"),
):
    if _env_path.exists():
        load_dotenv(_env_path)
        break

try:
    from app.models.schemas import AuditFinding, AuditResult
except ImportError:
    from backend.app.models.schemas import AuditFinding, AuditResult

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """\
You are the Multimodal Brand Compliance Auditor inside CampaignOS.
You analyze an influencer's draft video (.mp4 — both VISUAL frames and AUDIO/speech track),
together with their submitted Instagram caption_text and pinned_comment_text, against the
campaign's creator_brief (mandatory_rules, brief_5_points, caption_template, pinned_comment_template).

Return ONLY valid JSON strictly conforming to the AuditResult schema (snake_case):
- compliance_score: integer 0..100
- approved_for_brand: boolean (MUST be false if any mandatory rule has status "FAIL" or score < 70)
- summary: concise 1-2 sentence overall verdict in Romanian
- findings: list of objects, one per mandatory_rule (in order), each with:
  - rule: exact text of the rule checked
  - status: "PASS" | "WARN" | "FAIL"
  - timestamp:
      * "MM:SS" (e.g. "00:04") for visual/audio checks observed in the video, or "00:00" if absent throughout the video
      * "caption" for rules checked against caption_text
      * "pinned_comment" for rules checked against pinned_comment_text
  - reason: concise, concrete explanation in Romanian referencing what was actually seen, heard, or written.

Evaluation guidelines:
- Be strict and objective: do NOT mark a visual or verbal requirement as PASS unless you actually see/hear it in the video.
- Rules prefixed with `[Propus]`, `[Sugerat]`, or `[Suggested]` are STILL FULL MANDATORY REQUIREMENTS. Treat them with the exact same strictness (PASS / WARN / FAIL) as unmarked rules — never skip, soften, or treat them as optional.
- For legal disclosure (#ad / Parteneriat Plătit / #reclama) and brand @mentions, check both caption_text and pinned_comment_text carefully.
- For competitor brand safety, scan all frames for competitor logos/products; if clean, mark PASS with timestamp "00:00".
"""


def _is_fallback_enabled() -> bool:
    return os.getenv("DEMO_FALLBACK_CACHE", "false").strip().lower() in {
        "1",
        "true",
        "yes",
    }


def _build_audit_prompt(
    creator_brief: Dict[str, Any],
    caption_text: str,
    pinned_comment_text: str,
    brand_name: str = "",
    campaign_title: str = "",
) -> str:
    payload = {
        "campaign": {
            "brand_name": brand_name,
            "title": campaign_title,
        },
        "creator_brief": {
            "execution_summary": creator_brief.get("execution_summary", ""),
            "brief_5_points": creator_brief.get("brief_5_points") or [],
            "mandatory_rules": creator_brief.get("mandatory_rules") or [],
            "caption_template": creator_brief.get("caption_template", ""),
            "pinned_comment_template": creator_brief.get(
                "pinned_comment_template", ""
            ),
        },
        "creator_submission": {
            "caption_text": caption_text,
            "pinned_comment_text": pinned_comment_text,
        },
    }
    return (
        "Auditează videoclipul atașat (video + audio) împreună cu descrierea și "
        "comentariul fixat față de toate regulile din creator_brief:\n\n"
        + json.dumps(payload, ensure_ascii=False, indent=2)
    )


def _wait_for_file_active(
    client: Any,
    uploaded_file: Any,
    timeout_seconds: int = 120,
    poll_interval: float = 2.0,
) -> Any:
    """Poll Gemini Files API until the uploaded video finishes processing."""
    deadline = time.monotonic() + timeout_seconds
    current = uploaded_file

    while True:
        state_obj = getattr(current, "state", None)
        state_name = (
            getattr(state_obj, "name", None)
            or (str(state_obj) if state_obj is not None else "")
        ).upper()

        if "ACTIVE" in state_name or not state_name:
            return current
        if "FAILED" in state_name:
            raise RuntimeError(
                f"Procesarea video în Gemini Files API a eșuat (state={state_name})."
            )
        if time.monotonic() >= deadline:
            raise TimeoutError(
                f"Timeout ({timeout_seconds}s) așteptând procesarea video în Gemini Files API."
            )

        time.sleep(poll_interval)
        current = client.files.get(name=current.name)


def _normalize_audit_result(result: AuditResult) -> AuditResult:
    score = max(0, min(100, int(result.compliance_score)))
    has_fail = any(f.status == "FAIL" for f in result.findings)
    approved = bool(result.approved_for_brand) and (not has_fail) and score >= 70

    normalized_findings: List[AuditFinding] = []
    for f in result.findings:
        status = f.status if f.status in {"PASS", "WARN", "FAIL"} else "WARN"
        normalized_findings.append(
            AuditFinding(
                rule=f.rule.strip() or "Regulă brief",
                status=status,
                timestamp=(f.timestamp or "00:00").strip(),
                reason=f.reason.strip() or "Verificat de auditorul multimodal.",
            )
        )

    return AuditResult(
        compliance_score=score,
        approved_for_brand=approved,
        summary=result.summary.strip()
        or (
            "Draftul respectă regulile din brief și poate fi aprobat."
            if approved
            else "Draftul necesită ajustări înainte de aprobare."
        ),
        findings=normalized_findings,
    )


def build_demo_audit_result(
    variant: str,
    creator_brief: Dict[str, Any],
    caption_text: str,
    pinned_comment_text: str,
) -> AuditResult:
    """
    Deterministic audit result for 1-click demo testing (`demo_variant="fail"|"pass"`)
    or when DEMO_FALLBACK_CACHE=true and Gemini is temporarily unavailable.
    """
    rules: List[str] = list(creator_brief.get("mandatory_rules") or [])
    if not rules:
        rules = [
            "Produsul/brandul vizibil clar în cadru minim 3 secunde",
            "Menționare verbală clară a brandului",
            "Marcaj legal #ad sau Parteneriat Plătit",
            "Mențiune cont oficial brand în comentariul fixat / descriere",
            "Fără logo-uri sau produse concurente în fundal",
        ]

    is_pass = variant.strip().lower() == "pass"
    findings: List[AuditFinding] = []

    for idx, rule in enumerate(rules):
        rule_lower = rule.lower()
        is_caption_rule = any(
            kw in rule_lower for kw in ("#ad", "parteneriat", "marcaj", "descriere")
        )
        is_pinned_rule = any(
            kw in rule_lower for kw in ("comentariu", "pinned", "@")
        )

        if is_pass:
            if is_pinned_rule:
                ts = "pinned_comment"
                reason = "Mențiunea și CTA-ul din comentariul fixat sunt prezente și corecte."
            elif is_caption_rule:
                ts = "caption"
                reason = "Marcajul legal și elementele obligatorii sunt incluse în descriere."
            else:
                ts = f"00:{(idx + 1) * 3:02d}"
                reason = "Verificat în fluxul video/audio — respectă integral cerința din brief."
            findings.append(
                AuditFinding(rule=rule, status="PASS", timestamp=ts, reason=reason)
            )
        else:
            if idx == 0:
                findings.append(
                    AuditFinding(
                        rule=rule,
                        status="FAIL",
                        timestamp="00:04",
                        reason="Produsul apare parțial acoperit sub 1 secundă; necesită minim 3 secunde clar în cadru.",
                    )
                )
            elif is_pinned_rule:
                has_at = "@" in (pinned_comment_text or "") or "@" in (caption_text or "")
                findings.append(
                    AuditFinding(
                        rule=rule,
                        status="PASS" if has_at else "FAIL",
                        timestamp="pinned_comment",
                        reason=(
                            "Tag-ul brandului a fost detectat în text."
                            if has_at
                            else "Lipsește tag-ul oficial al brandului din comentariul fixat."
                        ),
                    )
                )
            elif is_caption_rule:
                combined_text = f"{caption_text} {pinned_comment_text}".lower()
                has_ad = "#ad" in combined_text or "parteneriat" in combined_text
                findings.append(
                    AuditFinding(
                        rule=rule,
                        status="PASS" if has_ad else "FAIL",
                        timestamp="caption",
                        reason=(
                            "Marcajul legal de publicitate este prezent."
                            if has_ad
                            else "Lipsește marcajul legal #ad sau Parteneriat Plătit din descriere."
                        ),
                    )
                )
            elif idx == 1:
                findings.append(
                    AuditFinding(
                        rule=rule,
                        status="WARN",
                        timestamp="00:09",
                        reason="Mențiunea verbală este rapidă și ușor acoperită de muzica de fundal.",
                    )
                )
            else:
                findings.append(
                    AuditFinding(
                        rule=rule,
                        status="PASS",
                        timestamp=f"00:{(idx + 1) * 3:02d}",
                        reason="Nu au fost detectate probleme pe această regulă.",
                    )
                )

    if is_pass:
        return _normalize_audit_result(
            AuditResult(
                compliance_score=96,
                approved_for_brand=True,
                summary="Draftul respectă toate regulile vizuale, audio și de text din brief și este gata pentru aprobarea agenției.",
                findings=findings,
            )
        )

    fail_count = sum(1 for f in findings if f.status == "FAIL")
    return _normalize_audit_result(
        AuditResult(
            compliance_score=max(25, 85 - fail_count * 22),
            approved_for_brand=False,
            summary=f"Draftul nu respectă {fail_count} reguli critice din brief și necesită refacere înainte de aprobare.",
            findings=findings,
        )
    )


def audit_deliverable_multimodal(
    video_path: Optional[Path | str],
    creator_brief: Dict[str, Any],
    caption_text: str,
    pinned_comment_text: str,
    brand_name: str = "",
    campaign_title: str = "",
    demo_variant: Optional[str] = None,
) -> AuditResult:
    """
    Multimodal compliance auditor powered exclusively by Google Gemini (`google-genai`).
    Analyzes `.mp4` (video + audio) + `caption_text` + `pinned_comment_text` against `creator_brief`.
    """
    if demo_variant and demo_variant.strip().lower() in {"pass", "fail"}:
        return build_demo_audit_result(
            variant=demo_variant,
            creator_brief=creator_brief,
            caption_text=caption_text,
            pinned_comment_text=pinned_comment_text,
        )

    if video_path is None:
        raise ValueError("Este necesar un fișier video (.mp4) sau un demo_variant ('pass'|'fail').")

    resolved_path = Path(video_path)
    if not resolved_path.exists():
        raise FileNotFoundError(f"Fișierul video nu a fost găsit: {resolved_path}")

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        if _is_fallback_enabled():
            logger.warning("GEMINI_API_KEY lipsește; folosim fallback deterministic pentru audit.")
            return build_demo_audit_result(
                variant="fail",
                creator_brief=creator_brief,
                caption_text=caption_text,
                pinned_comment_text=pinned_comment_text,
            )
        raise RuntimeError("GEMINI_API_KEY nu este configurat pentru compliance_auditor.")

    model_name = (
        os.getenv("GEMINI_VIDEO_MODEL", "").strip()
        or os.getenv("GEMINI_MULTIMODAL_MODEL", "").strip()
        or os.getenv("GEMINI_TEXT_MODEL", "").strip()
        or "gemini-3.5-flash-lite"
    )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    mime_type, _ = mimetypes.guess_type(str(resolved_path))
    if not mime_type or not mime_type.startswith("video/"):
        mime_type = "video/mp4"

    uploaded_file = None
    try:
        logger.info("Uploading %s (%s) to Gemini Files API...", resolved_path.name, mime_type)
        uploaded_file = client.files.upload(
            file=str(resolved_path),
            config={"mime_type": mime_type},
        )
        active_file = _wait_for_file_active(client, uploaded_file)

        prompt = _build_audit_prompt(
            creator_brief=creator_brief,
            caption_text=caption_text,
            pinned_comment_text=pinned_comment_text,
            brand_name=brand_name,
            campaign_title=campaign_title,
        )

        response = client.models.generate_content(
            model=model_name,
            contents=[active_file, prompt],
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=AuditResult,
                temperature=0.1,
            ),
        )

        parsed = getattr(response, "parsed", None)
        if isinstance(parsed, AuditResult):
            return _normalize_audit_result(parsed)
        if parsed is not None:
            return _normalize_audit_result(AuditResult.model_validate(parsed))

        raw_json = (response.text or "").strip()
        if not raw_json:
            raise RuntimeError("Gemini a returnat un răspuns gol pentru compliance_auditor.")
        return _normalize_audit_result(AuditResult.model_validate_json(raw_json))
    except Exception as exc:
        logger.exception("Gemini multimodal audit failed: %s", exc)
        if _is_fallback_enabled():
            logger.warning("Using DEMO_FALLBACK_CACHE fallback for compliance_auditor.")
            return build_demo_audit_result(
                variant="fail",
                creator_brief=creator_brief,
                caption_text=caption_text,
                pinned_comment_text=pinned_comment_text,
            )
        raise RuntimeError(f"Eroare la auditul multimodal Gemini: {exc}") from exc
    finally:
        if uploaded_file is not None and getattr(uploaded_file, "name", None):
            try:
                client.files.delete(name=uploaded_file.name)
            except Exception:
                logger.debug("Cleanup Gemini uploaded file failed (ignored).")


LIVE_POST_SYSTEM_PROMPT = """\
You are the Live Post Compliance Auditor inside CampaignOS.
You verify a creator's PUBLISHED social media post (YouTube Shorts / YouTube video) against the
campaign's creator_brief (mandatory_rules, brief_5_points, caption_template, pinned_comment_template).

You are given:
- Live YouTube Data API v3 metadata: title, description, tags, channel_title, privacy_status,
  duration_seconds, published_at, and top_comments (which may include the creator's pinned comment).
- When video frames/audio are attached via YouTube URI, analyze BOTH the visual/audio content AND the
  live metadata/comments.
- When only metadata/comments are available (e.g. an unlisted YouTube video whose stream could not be
  fetched directly), evaluate all text/description/hashtag/mention/comment rules strictly from the live
  metadata, and mark visual/audio-only rules as "WARN" with a clear Romanian note that visual/audio
  confirmation requires direct review on the unlisted video.
- Rules prefixed with `[Propus]`, `[Sugerat]`, or `[Suggested]` are STILL FULL MANDATORY REQUIREMENTS.
  Evaluate them with the exact same strictness (PASS / WARN / FAIL) as unmarked rules — never skip,
  downgrade, or treat them as optional.

Return ONLY valid JSON strictly conforming to the AuditResult schema (snake_case):
- compliance_score: integer 0..100
- approved_for_brand: boolean (MUST be false if any mandatory rule has status "FAIL" or score < 70)
- summary: concise 1-2 sentence overall verdict in Romanian about the live published post
- findings: list of objects, one per mandatory_rule (in order), each with:
  - rule: exact text of the rule checked
  - status: "PASS" | "WARN" | "FAIL"
  - timestamp: "MM:SS" if observed in video, "description" / "title" / "comments" / "metadata" for text checks
  - reason: concise, concrete explanation in Romanian referencing what was actually found in the live post.
"""


def audit_live_post_compliance(
    *,
    live_url: str,
    video_id: str,
    live_metadata: Dict[str, Any],
    creator_brief: Dict[str, Any],
    brand_name: str = "",
    campaign_title: str = "",
) -> Dict[str, Any]:
    """
    Verify compliance of a published YouTube / YouTube Shorts post against the campaign brief
    using Google Gemini (`google-genai`).
    Tries multimodal YouTube URL inspection first, and falls back seamlessly to metadata +
    comments compliance audit if the unlisted video URI is not directly readable by Gemini.
    """
    from datetime import datetime, timezone

    checked_at = (
        datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY nu este configurat pentru auditul postării live."
        )

    model_name = (
        os.getenv("GEMINI_VIDEO_MODEL", "").strip()
        or os.getenv("GEMINI_MULTIMODAL_MODEL", "").strip()
        or os.getenv("GEMINI_TEXT_MODEL", "").strip()
        or "gemini-2.5-flash"
    )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)

    payload = {
        "campaign": {
            "brand_name": brand_name,
            "title": campaign_title,
        },
        "creator_brief": {
            "execution_summary": creator_brief.get("execution_summary", ""),
            "brief_5_points": creator_brief.get("brief_5_points") or [],
            "mandatory_rules": creator_brief.get("mandatory_rules") or [],
            "caption_template": creator_brief.get("caption_template", ""),
            "pinned_comment_template": creator_brief.get(
                "pinned_comment_template", ""
            ),
        },
        "live_post": {
            "live_url": live_url,
            "video_id": video_id,
            "platform": live_metadata.get("platform", "youtube_shorts"),
            "title": live_metadata.get("title", ""),
            "description": live_metadata.get("description", ""),
            "tags": live_metadata.get("tags") or [],
            "channel_title": live_metadata.get("channel_title", ""),
            "published_at": live_metadata.get("published_at", ""),
            "privacy_status": live_metadata.get("privacy_status", ""),
            "duration_seconds": live_metadata.get("duration_seconds"),
            "top_comments": live_metadata.get("top_comments") or [],
        },
    }

    prompt_text = (
        "Verifică conformitatea postării LIVE publicate pe YouTube față de brief-ul campaniei:\n\n"
        + json.dumps(payload, ensure_ascii=False, indent=2)
    )

    youtube_watch_url = f"https://www.youtube.com/watch?v={video_id}"
    video_analyzed = False
    response = None

    try:
        video_part = types.Part.from_uri(
            file_uri=youtube_watch_url,
            mime_type="video/mp4",
        )
        response = client.models.generate_content(
            model=model_name,
            contents=[video_part, prompt_text],
            config=types.GenerateContentConfig(
                system_instruction=LIVE_POST_SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=AuditResult,
                temperature=0.1,
            ),
        )
        video_analyzed = True
    except Exception as exc:
        logger.info(
            "Direct YouTube URI multimodal audit unavailable for %s (%s); "
            "falling back to metadata + comments compliance audit.",
            video_id,
            exc,
        )
        fallback_note = (
            "\n\nNotă tehnică: Fluxul video direct de pe YouTube nu a putut fi accesat automat "
            "(posibil video Unlisted). Evaluează strict toate regulile verificabile din titlu, "
            "descriere, tag-uri, durată și comentarii, iar pentru regulile strict vizuale/audio "
            "marchează status 'WARN' cu explicație clară."
        )
        response = client.models.generate_content(
            model=model_name,
            contents=[prompt_text + fallback_note],
            config=types.GenerateContentConfig(
                system_instruction=LIVE_POST_SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=AuditResult,
                temperature=0.1,
            ),
        )
        video_analyzed = False

    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, AuditResult):
        normalized = _normalize_audit_result(parsed)
    elif parsed is not None:
        normalized = _normalize_audit_result(AuditResult.model_validate(parsed))
    else:
        raw_json = (response.text or "").strip()
        if not raw_json:
            raise RuntimeError(
                "Gemini a returnat un răspuns gol pentru auditul postării live."
            )
        normalized = _normalize_audit_result(AuditResult.model_validate_json(raw_json))

    result_dict = normalized.model_dump()
    result_dict["video_analyzed"] = video_analyzed
    result_dict["checked_at"] = checked_at
    return result_dict
