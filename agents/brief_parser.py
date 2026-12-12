from __future__ import annotations

import io
import logging
import os
import re
import sys
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv

# Ensure project root & backend/ are importable regardless of working directory
ROOT_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT_DIR / "backend"
for _p in (str(ROOT_DIR), str(BACKEND_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

load_dotenv(BACKEND_DIR / ".env")

try:
    from app.models.schemas import AgencyBrief, BriefParseOutput, CreatorBrief
except ImportError:
    from backend.app.models.schemas import AgencyBrief, BriefParseOutput, CreatorBrief

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """\
You are a Senior Influencer Marketing Strategist and Campaign Brief Analyst inside CampaignOS.
Your job is to transform a raw campaign brief (even a very short or summary brief) into TWO
actionable summaries (`agency_brief` and `creator_brief`) in a single structured JSON response
strictly matching the BriefParseOutput schema (snake_case keys).

CORE PRINCIPLES:
1. DISTINGUISH FACT vs. PROPOSAL (`[Propus]`):
   - Any detail EXPLICITLY stated in the raw brief must be extracted accurately WITHOUT any prefix.
   - When the brief is brief/incomplete and omits qualitative details (audience, vibe/tone,
     objectives, brand safety, execution steps, verifiable compliance rules, caption template,
     or pinned comment template), DO NOT leave them empty: intelligently estimate and propose
     practical, high-value defaults tailored to the brand, product, and event/context — and
     ALWAYS prefix every AI-proposed text or list item with `[Propus] ` (or `[Suggested] ` if
     the input brief is in English).
   - If a list mixes explicit brief items and AI-proposed items, keep explicit items unmarked
     and prefix ONLY the AI-proposed items with `[Propus] `.
2. INTERPRETING NON-DEX / DOMAIN / COMPOUND / SLANG TERMS:
   - Briefs often contain event names, brand names, neologisms, compound words, English/marketing
     slang, or acronyms that are not in a standard Romanian dictionary (e.g. "Hackstage", "UGC",
     "GRWM", "POV", "hook", "drop", "soundcheck", "backstage", "unboxing", festival/tech names).
   - Interpret their meaning from word structure, etymology, and real-world industry/event
     context (for example, "Hackstage" = hackathon / tech & creative stage event; "UGC" =
     authentic user-generated style video) and use that understanding to infer relevant audience,
     vibe, semantic matching keywords, execution steps, and rules.
3. STRICT NUMERIC THRESHOLDS (NO INVENTED NUMBERS):
   - NEVER invent numeric filtering thresholds or budgets that are not explicitly in the brief:
     * `budget_eur`: integer EUR ONLY if explicitly stated in the brief; otherwise `0`.
     * `deadline_date`: `YYYY-MM-DD` ONLY if explicitly stated in the brief (or provided via
       explicit deadline_date note); otherwise `""`.
     * `min_avg_views`: integer ONLY if explicitly required by the brief; otherwise `0`.
     * `min_engagement_rate`: float percentage ONLY if explicitly required by the brief;
       otherwise `0`.

FIELD SPECIFICATION:
1. Top-level campaign metadata:
- brand_name: Official brand / sponsor name from the brief.
- title: Short, clear campaign title.
- budget_eur: Integer EUR if explicitly mentioned, else 0.
- deadline_date: YYYY-MM-DD if explicitly mentioned, else "".

2. agency_brief (Internal strategy & 2-stage creator matching):
- min_avg_views: Explicitly required minimum average views, else 0.
- min_engagement_rate: Explicitly required minimum engagement %, else 0.
- strategic_summary: Concise 1-2 sentence strategic summary grounded in the brief.
- target_audience: Target demographic (age, country/city, interests). If not stated in brief,
  propose a realistic audience based on the brand/event and prefix with `[Propus] `.
- desired_vibe: Tone, energy, and visual/editorial style. If not stated in brief, propose one
  fitting the brand/event and prefix with `[Propus] `.
- target_keywords: 4 to 8 concise lowercase keywords/phrases for semantic creator matching,
  combining terms from the brief with contextually interpreted concepts (e.g. for "Hackstage":
  "hackstage", "hackathon", "tech", "creativitate", "eveniment", plus brand/product terms).
- objectives: 2 to 4 clear campaign objectives (extract explicit ones unmarked; propose missing
  ones prefixed with `[Propus] `).
- brand_safety_notes: Competitor exclusions and brand safety restrictions (if not stated in
  brief, propose sensible category-appropriate notes prefixed with `[Propus] `, without naming
  specific competitors unless mentioned in the brief).

3. creator_brief (Actionable execution guide sent to creators & used by the AI compliance auditor):
- execution_summary: 1-2 clear, friendly sentences explaining what the creator must film/deliver.
- brief_5_points: 3 to 5 short, numbered actionable steps ("1. ...", "2. ...", ...). Keep explicit
  requirements from the brief unmarked, and mark AI-proposed steps like `"2. [Propus] ..."`.
- mandatory_rules: 3 to 5 concrete, verifiable compliance rules so the multimodal AI auditor can
  unambiguously grade each rule PASS, WARN, or FAIL (covering product visibility, verbal/text
  mention, legal disclosure, hashtags/mentions, or brand safety). Keep explicit rules unmarked;
  prefix AI-proposed rules with `[Propus] `.
- caption_template: Ready-to-use caption template. If not specified in brief, propose one with
  relevant hashtags/mentions and prefix with `[Propus] `.
- pinned_comment_template: Ready-to-use pinned comment template. If not specified in brief,
  propose one and prefix with `[Propus] `.

Rules:
- Match the language of the input brief (Romanian for Romanian briefs, English for English briefs).
- Never invent specific competitor brand names not present in the brief.
- Output ONLY valid JSON conforming strictly to the schema.
"""


# ---------------------------------------------------------------------------
# PDF & Text Extraction Helpers
# ---------------------------------------------------------------------------


def extract_text_from_pdf(pdf_bytes: bytes) -> str:
    """Extract readable plain text from raw PDF bytes using pypdf."""
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(pdf_bytes))
    pages: List[str] = []
    for page in reader.pages:
        page_text = (page.extract_text() or "").strip()
        if page_text:
            pages.append(page_text)
    return "\n\n".join(pages).strip()


def extract_brief_text(
    brief_text: Optional[str] = None,
    file_bytes: Optional[bytes] = None,
    filename: Optional[str] = None,
) -> str:
    """Extract and combine raw brief text from direct string input and/or uploaded .pdf/.txt file."""
    parts: List[str] = []

    if brief_text and brief_text.strip():
        parts.append(brief_text.strip())

    if file_bytes:
        is_pdf = bool(
            (filename and filename.lower().endswith(".pdf"))
            or file_bytes.lstrip().startswith(b"%PDF")
        )
        if is_pdf:
            extracted = extract_text_from_pdf(file_bytes)
        else:
            try:
                extracted = file_bytes.decode("utf-8").strip()
            except UnicodeDecodeError:
                extracted = file_bytes.decode("latin-1", errors="ignore").strip()

        if extracted:
            parts.append(extracted)

    combined = "\n\n".join(parts).strip()
    if not combined:
        raise ValueError("Brief-ul este gol. Furnizează 'brief_text' sau un fișier '.pdf'/'.txt' valid.")
    return combined


# ---------------------------------------------------------------------------
# Provider Calls (Gemini Primary, OpenAI Fallback)
# ---------------------------------------------------------------------------


def _build_user_prompt(raw_brief_text: str, deadline_date: Optional[str] = None) -> str:
    prompt = f"RAW CAMPAIGN BRIEF:\n\"\"\"\n{raw_brief_text.strip()}\n\"\"\""
    if deadline_date and deadline_date.strip():
        prompt += (
            f"\n\nNOTE: The agency explicitly set deadline_date to '{deadline_date.strip()}'. "
            "Use this exact deadline_date in the output."
        )
    return prompt


def _parse_with_gemini(raw_brief_text: str, deadline_date: Optional[str] = None) -> BriefParseOutput:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY nu este configurat.")

    model_name = os.getenv("GEMINI_TEXT_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=model_name,
        contents=_build_user_prompt(raw_brief_text, deadline_date),
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            response_mime_type="application/json",
            response_schema=BriefParseOutput,
            temperature=0.2,
        ),
    )

    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, BriefParseOutput):
        return parsed
    if parsed is not None:
        return BriefParseOutput.model_validate(parsed)

    raw_json = (response.text or "").strip()
    if not raw_json:
        raise RuntimeError("Gemini a returnat un răspuns gol pentru brief_parser.")
    return BriefParseOutput.model_validate_json(raw_json)


def _parse_with_openai(raw_brief_text: str, deadline_date: Optional[str] = None) -> BriefParseOutput:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY nu este configurat.")

    model_name = os.getenv("OPENAI_TEXT_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"

    from openai import OpenAI

    client = OpenAI(api_key=api_key)
    completion = client.beta.chat.completions.parse(
        model=model_name,
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": _build_user_prompt(raw_brief_text, deadline_date)},
        ],
        response_format=BriefParseOutput,
        temperature=0.2,
    )

    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise RuntimeError("OpenAI nu a returnat un obiect structurat BriefParseOutput.")
    return BriefParseOutput.model_validate(parsed)


# ---------------------------------------------------------------------------
# Deterministic Fallback (when DEMO_FALLBACK_CACHE=true and AI is unavailable)
# ---------------------------------------------------------------------------


def _is_fallback_enabled() -> bool:
    return os.getenv("DEMO_FALLBACK_CACHE", "false").strip().lower() in {"1", "true", "yes"}


def _fallback_parse_brief(raw_brief_text: str, deadline_date: Optional[str] = None) -> BriefParseOutput:
    lowered = raw_brief_text.lower()

    # Exact canonical fallback for the VoltEdge × Beach, Please! demo brief
    if "voltedge" in lowered and "beach" in lowered:
        return BriefParseOutput(
            brand_name="VoltEdge Energy",
            title="VoltEdge × Beach, Please! 2026 Activation",
            budget_eur=15000,
            deadline_date=deadline_date or "2026-12-20",
            agency_brief=AgencyBrief(
                min_avg_views=150000,
                min_engagement_rate=5.5,
                strategic_summary=(
                    "Activare Gen Z pentru lansarea VoltEdge la Beach, Please!, "
                    "focus pe energie și backstage."
                ),
                target_audience="16-26 ani, România, fani festivaluri de muzică urbană",
                desired_vibe="Energic, dinamic, direct-to-camera",
                target_keywords=["festival", "beach please", "muzica", "energie", "nightlife"],
                objectives=[
                    "Awareness pe segmentul Gen Z înainte și în timpul festivalului",
                    "Asociere naturală a produsului cu atmosfera de scenă",
                ],
                brand_safety_notes=(
                    "Fără creatori asociați cu branduri concurente de băuturi energizante."
                ),
            ),
            creator_brief=CreatorBrief(
                execution_summary=(
                    "Filmează un Reel energic de 15-30s în care integrezi natural doza VoltEdge "
                    "în pregătirea pentru festival."
                ),
                brief_5_points=[
                    "1. Arată doza VoltEdge clar în primele 5 secunde ale clipului (minim 3s).",
                    "2. Spune natural: 'Ne vedem la scena VoltEdge de la Beach, Please!'",
                    "3. Păstrează un ritm dinamic, specific atmosferei de festival.",
                    "4. Folosește descrierea și comentariul fixat din brief.",
                    "5. Verifică fundalul: fără alte branduri de băuturi în cadru.",
                ],
                mandatory_rules=[
                    "Doza VoltEdge Energy vizibilă clar în cadru minim 3 secunde",
                    "Menționare verbală VoltEdge și Beach, Please!",
                    "Marcaj legal #ad sau Parteneriat Plătit",
                    "Mențiune @voltedge.ro în comentariul fixat / descriere",
                    "Fără logo-uri de băuturi concurente în fundal",
                ],
                caption_template=(
                    "Energie maximă înainte de show! Ne vedem la Beach, Please! #ad #BeachPlease"
                ),
                pinned_comment_template=(
                    "Parteneriat plătit cu @voltedge.ro ⚡ Ne vedem la scena VoltEdge!"
                ),
            ),
        )

    # Generic deterministic extraction for arbitrary briefs
    brand_match = re.search(r"(?:Brand|Sponsor|Client)\s*:\s*([^\n(]+)", raw_brief_text, re.IGNORECASE)
    title_match = re.search(r"(?:Titlu(?:\s+Campanie)?|Title|Campaign)\s*:\s*([^\n]+)", raw_brief_text, re.IGNORECASE)
    budget_match = re.search(r"(\d[\d\.,\s]*)\s*(?:EUR|€)", raw_brief_text, re.IGNORECASE)
    deadline_match = re.search(r"(20\d{2}-\d{2}-\d{2})", raw_brief_text)
    views_match = re.search(r"(\d[\d\.,]*)\s*(?:avg_views|views|vizualiz)", raw_brief_text, re.IGNORECASE)
    er_match = re.search(r"(\d+(?:[\.,]\d+)?)\s*%\s*(?:engagement|er)?", raw_brief_text, re.IGNORECASE)

    brand_name = brand_match.group(1).strip() if brand_match else "Brand Campaign"
    title = title_match.group(1).strip() if title_match else f"{brand_name} Influencer Activation"

    budget_eur = 10000
    if budget_match:
        digits = re.sub(r"[^\d]", "", budget_match.group(1))
        if digits:
            budget_eur = int(digits)

    min_avg_views = 100000
    if views_match:
        digits = re.sub(r"[^\d]", "", views_match.group(1))
        if digits:
            min_avg_views = int(digits)

    min_er = 4.0
    if er_match:
        min_er = float(er_match.group(1).replace(",", "."))

    resolved_deadline = (
        (deadline_date.strip() if deadline_date and deadline_date.strip() else None)
        or (deadline_match.group(1) if deadline_match else "2026-12-20")
    )

    first_line = next((line.strip() for line in raw_brief_text.splitlines() if line.strip()), title)
    handle_match = re.search(r"(@[A-Za-z0-9_.]+)", raw_brief_text)
    brand_handle = handle_match.group(1) if handle_match else f"@{re.sub(r'[^a-z0-9]', '', brand_name.lower()) or 'brand'}"

    return BriefParseOutput(
        brand_name=brand_name,
        title=title,
        budget_eur=budget_eur,
        deadline_date=resolved_deadline,
        agency_brief=AgencyBrief(
            min_avg_views=min_avg_views,
            min_engagement_rate=min_er,
            strategic_summary=first_line[:240],
            target_audience="18-30 ani, România, audiență digitală activă pe Instagram",
            desired_vibe="Autentic, dinamic, direct-to-camera",
            target_keywords=["instagram", "reel", "lifestyle", brand_name.lower()],
            objectives=[
                f"Creștere awareness pentru {brand_name}",
                "Integrare autentică de produs în conținut video scurt",
            ],
            brand_safety_notes="Fără branduri concurente în cadru și fără conținut controversat.",
        ),
        creator_brief=CreatorBrief(
            execution_summary=(
                f"Filmează un Instagram Reel autentic de 15-30s care prezintă natural {brand_name}."
            ),
            brief_5_points=[
                f"1. Prezintă clar {brand_name} în primele 5 secunde ale clipului.",
                "2. Menționează verbal brandul și mesajul cheie din brief.",
                "3. Menține un ritm dinamic și o filmare clară, bine luminată.",
                f"4. Include #ad / Parteneriat Plătit și mențiunea {brand_handle}.",
                "5. Verifică fundalul să nu apară branduri concurente.",
            ],
            mandatory_rules=[
                f"Produsul/brandul {brand_name} vizibil clar în cadru minim 3 secunde",
                f"Menționare verbală clară a brandului {brand_name}",
                "Marcaj legal #ad sau Parteneriat Plătit în descriere",
                f"Mențiune {brand_handle} în descriere sau comentariul fixat",
                "Fără logo-uri sau produse concurente în cadru",
            ],
            caption_template=f"Descoperă {brand_name}! #ad {brand_handle}",
            pinned_comment_template=f"Parteneriat plătit cu {brand_handle}",
        ),
    )


# ---------------------------------------------------------------------------
# Normalization & Public Entrypoint
# ---------------------------------------------------------------------------


def _normalize_output(output: BriefParseOutput, deadline_date: Optional[str] = None) -> BriefParseOutput:
    if deadline_date and deadline_date.strip():
        output.deadline_date = deadline_date.strip()
    else:
        output.deadline_date = (output.deadline_date or "").strip()

    output.brand_name = output.brand_name.strip() or "Campaign Brand"
    output.title = output.title.strip() or f"{output.brand_name} Activation"
    output.budget_eur = max(0, int(output.budget_eur))

    output.agency_brief.min_avg_views = max(0, int(output.agency_brief.min_avg_views))
    output.agency_brief.min_engagement_rate = max(0.0, round(float(output.agency_brief.min_engagement_rate), 2))
    output.agency_brief.strategic_summary = (output.agency_brief.strategic_summary or "").strip()
    output.agency_brief.target_audience = (output.agency_brief.target_audience or "").strip()
    output.agency_brief.desired_vibe = (output.agency_brief.desired_vibe or "").strip()
    output.agency_brief.brand_safety_notes = (output.agency_brief.brand_safety_notes or "").strip()
    output.agency_brief.target_keywords = list(
        dict.fromkeys(kw.strip().lower() for kw in output.agency_brief.target_keywords if kw and kw.strip())
    )
    output.agency_brief.objectives = [
        obj.strip() for obj in output.agency_brief.objectives if obj and obj.strip()
    ]

    output.creator_brief.execution_summary = (output.creator_brief.execution_summary or "").strip()
    output.creator_brief.caption_template = (output.creator_brief.caption_template or "").strip()
    output.creator_brief.pinned_comment_template = (output.creator_brief.pinned_comment_template or "").strip()
    output.creator_brief.brief_5_points = [
        pt.strip() for pt in output.creator_brief.brief_5_points if pt and pt.strip()
    ]
    output.creator_brief.mandatory_rules = [
        rule.strip() for rule in output.creator_brief.mandatory_rules if rule and rule.strip()
    ]
    return output


def parse_brief(
    raw_brief_text: str,
    deadline_date: Optional[str] = None,
    provider: Optional[str] = None,
) -> BriefParseOutput:
    """
    Parse a raw campaign brief into a dual summary (agency_brief + creator_brief)
    in a single structured AI call.

    Provider priority:
    1. Explicit `provider` argument ("gemini" | "openai"), if provided.
    2. Google Gemini (`GEMINI_API_KEY`, default).
    3. OpenAI (`OPENAI_API_KEY`), if configured.
    4. Raise an error if no AI provider succeeds.
    """
    cleaned_text = (raw_brief_text or "").strip()
    if not cleaned_text:
        raise ValueError("raw_brief_text nu poate fi gol.")

    provider_order: List[str]
    if provider:
        normalized_provider = provider.strip().lower()
        if normalized_provider not in {"gemini", "openai"}:
            raise ValueError(f"Provider invalid: {provider}. Folosește 'gemini' sau 'openai'.")
        provider_order = [normalized_provider]
    else:
        provider_order = []
        if os.getenv("GEMINI_API_KEY", "").strip():
            provider_order.append("gemini")
        if os.getenv("OPENAI_API_KEY", "").strip():
            provider_order.append("openai")

    errors: List[str] = []
    for current_provider in provider_order:
        try:
            if current_provider == "gemini":
                result = _parse_with_gemini(cleaned_text, deadline_date=deadline_date)
            else:
                result = _parse_with_openai(cleaned_text, deadline_date=deadline_date)
            return _normalize_output(result, deadline_date=deadline_date)
        except Exception as exc:
            logger.warning("Brief parser failed with provider '%s': %s", current_provider, exc)
            errors.append(f"{current_provider}: {exc}")


    raise RuntimeError(
        "Nu s-a putut parsa brief-ul cu niciun provider AI. "
        + ("; ".join(errors) if errors else "Configurează GEMINI_API_KEY sau OPENAI_API_KEY.")
    )


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    sample_path = (
        Path(sys.argv[1])
        if len(sys.argv) > 1
        else ROOT_DIR / "backend" / "app" / "seed" / "demo_brief.txt"
    )
    file_bytes = sample_path.read_bytes()
    text = extract_brief_text(file_bytes=file_bytes, filename=sample_path.name)
    parsed = parse_brief(text)
    print(parsed.model_dump_json(indent=2))
