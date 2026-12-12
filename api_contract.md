# API Contract — CampaignOS (MVP 12H · Strict `snake_case`)

**Base URL (Producție EC2 / Nginx + Cloudflare):** `https://app.w-digitalsolutions.ro` (rutele `/api/*` și `/uploads/*` sunt rutate de Nginx către FastAPI `:8000`)

**Base URL (Local):** `http://localhost:8000`

**Frontend Stack:** Next.js (App Router, **JavaScript pur — fără TypeScript**)

**Backend Stack:** Python FastAPI + SQLModel (**1 singură bază de date:** `campaign_os.db`)

## 0. Reguli de sincronizare (Backend ↔ Frontend & Multi-Provider AI)

1. **Strict `snake_case` peste tot:** Nicio cheie JSON nu se redenumește în `camelCase` în Frontend sau Backend.
2. **Contract-First:** Nu redenumiți și nu ștergeți câmpuri existente fără acord și `git push` pe acest fișier. Câmpurile noi se adaugă opțional, cu valoare default.
3. **Agenți AI Agnostici de Provider (Gemini + OpenAI):**
   * Contractul API și baza de date **nu depind de modelul AI** folosit în spate.
   * **Recomandare de împărțire:**
     * `compliance_auditor.py` (video `.mp4` + audio + caption + comentariu fixat) → **Google Gemini** (`GEMINI_API_KEY`, multimodal nativ).
     * `brief_parser.py` / `creator_matcher.py` / `creator_enricher.py` → pot folosi fie **Google Gemini**, fie **OpenAI** (`OPENAI_API_KEY`), atât timp cât respectă exact schemele JSON de mai jos (*Structured Outputs*).
4. **Enum-uri oficiale (Exact strings):**
   * `campaigns.status`: `"DRAFT"` | `"MATCHING"` | `"ACTIVE"` | `"COMPLETED"`
   * `deliverables.state`: `"BRIEFED"` | `"DRAFT_UPLOADED"` | `"AGENCY_REVIEW"` | `"APPROVED"` | `"PUBLISHED"`
   * `deliverables.assignment_data.publish_mode`: `"festival_page"` | `"creator_collab"`
   * `deliverables.audit_result.findings[].status`: `"PASS"` | `"WARN"` | `"FAIL"`

## 1. Infrastructură & Demo Reset

### `GET /api/health`

Verifică disponibilitatea backend-ului (folosit de Nginx și la testele inițiale).

**Response (`200 OK`):**

```json
{
  "status": "ok",
  "app": "CampaignOS",
  "db": "campaign_os.db",
  "providers": {
    "gemini_configured": true,
    "openai_configured": true
  }
}
```

### `POST /api/demo/reset`

Șterge conturile conectate live prin OAuth (`is_oauth_live = true`), curăță testele și re-populează baza `campaign_os.db` cu `roster_demo.json` + campania demo curată.

**Request:** `{}`

**Response (`200 OK`):**

```json
{
  "status": "reset_ok",
  "default_slug": "voltedge-beach-please-2026"
}
```

## 2. Roster Creatori & Instagram OAuth Sandbox

### `GET /api/creators`

Returnează lista completă a creatorilor din roster (atât cei din `roster_demo.json`, cât și contul conectat live prin Instagram OAuth).

**Response (`200 OK`):**

```json
{
  "creators": [
    {
      "id": "cr_001",
      "handle": "@alexiamusic",
      "name": "Alexia M.",
      "is_oauth_live": false,
      "profile_data": {
        "platform": "instagram",
        "bio": "Urban pop artist | Live at Beach, Please! 2026",
        "followers": 185000,
        "avg_views": 410000,
        "avg_likes": 34200,
        "avg_comments": 412,
        "avg_shares": 2850,
        "engagement_rate": 8.4,
        "category": "Music & Festival",
        "audience": "Gen Z 16-24, România, festival & urban pop",
        "tone_of_voice": "Energic, autentic, direct-to-camera",
        "brand_fit_tags": ["festival", "energy", "music", "nightlife"],
        "rate_card_eur": 3500
      },
      "created_at": "2026-12-11T10:00:00Z"
    }
  ]
}
```

### `GET /api/creators/{creator_id}`

Returnează profilul unui creator + lista postărilor lui din `creator_posts`.

**Response (`200 OK`):**

```json
{
  "creator": {
    "id": "cr_001",
    "handle": "@alexiamusic",
    "name": "Alexia M.",
    "is_oauth_live": false,
    "profile_data": { "...": "..." },
    "created_at": "2026-12-11T10:00:00Z"
  },
  "posts": [
    {
      "id": "ig_post_001",
      "creator_id": "cr_001",
      "post_data": {
        "permalink": "https://instagram.com/reel/demo_alexia_01",
        "media_type": "REEL",
        "posted_at": "2026-11-18T17:30:00Z",
        "caption": "Energie maximă înainte de soundcheck! #festival #music",
        "audio_track": "Original Sound - Alexia M.",
        "views": 430000,
        "likes": 34200,
        "comments_count": 412,
        "shares": 2850,
        "sample_comments": [
          { "text": "Ne vedem în față la scenă la Beach Please!!", "likes": 84 }
        ]
      }
    }
  ]
}
```

### `GET /api/auth/instagram/login`

Redirecționează browserul către pagina oficială Meta / Instagram Login (OAuth Sandbox).

### `GET /api/auth/instagram/callback?code=...`

Primește codul de la Meta (`https://app.w-digitalsolutions.ro/api/auth/instagram/callback`), extrage profilul + postările + insights + comentariile, calculează determinist metricile în Python, rulează `creator_enricher.py`, salvează creatorul în `creators` (`is_oauth_live = true`) și postările în `creator_posts`, apoi face **302 Redirect** către Frontend:

`https://app.w-digitalsolutions.ro/dashboard/creator?oauth_status=connected&creator_id={new_creator_id}`

## 3. Campanii, Parsare Brief (2 Rezumate) & Matching în 2 Etape

### `POST /api/campaigns/parse-brief`

Primește brief-ul brut (text sau PDF), rulează `brief_parser.py` (generează simultan `agency_brief` și `creator_brief`), apoi rulează **Etapa 1** (filtru determinist Python) + **Etapa 2** (`creator_matcher.py`) și creează campania + livrabilele inițiale în starea `"BRIEFED"`.

**Request (`multipart/form-data`):**

* `brief_text`: `string` (opțional dacă există `brief_file`)
* `brief_file`: `UploadFile` (`.pdf` sau `.txt`, opțional)
* `deadline_date`: `string` (opțional, format `"YYYY-MM-DD"`)

**Response (`200 OK`):** `CampaignDetailResponse` (vezi schema de la `GET /api/campaigns/{slug}`).

### `POST /api/campaigns/demo-brief`

Încarcă instant scenariul demo pre-configurat (*VoltEdge Energy × Beach, Please! 2026*) cu 1 click.

**Request:** `{}`

**Response (`200 OK`):** `CampaignDetailResponse`.

### `GET /api/campaigns`

Listează campaniile existente (pentru selectorul din Dashboard-ul Agenției).

**Response (`200 OK`):**

```json
{
  "campaigns": [
    {
      "id": "cmp_voltedge_2026",
      "slug": "voltedge-beach-please-2026",
      "brand_name": "VoltEdge Energy",
      "title": "VoltEdge × Beach, Please! 2026 Activation",
      "status": "ACTIVE",
      "budget_eur": 15000,
      "deadline_date": "2026-12-20",
      "created_at": "2026-12-11T10:15:00Z"
    }
  ]
}
```

### `GET /api/campaigns/{slug}`

Returnează campania completă (cu ambele rezumate: `agency_brief` și `creator_brief`) și toate livrabilele asociate.

**Response (`200 OK` — `CampaignDetailResponse`):**

```json
{
  "campaign": {
    "id": "cmp_voltedge_2026",
    "slug": "voltedge-beach-please-2026",
    "brand_name": "VoltEdge Energy",
    "title": "VoltEdge × Beach, Please! 2026 Activation",
    "status": "ACTIVE",
    "budget_eur": 15000,
    "deadline_date": "2026-12-20",
    "raw_brief_text": "Brief complet VoltEdge Energy pentru Beach, Please! 2026...",
    "agency_brief": {
      "min_avg_views": 150000,
      "min_engagement_rate": 5.5,
      "strategic_summary": "Activare Gen Z pentru lansarea VoltEdge la Beach, Please!, focus pe energie și backstage.",
      "target_audience": "16-26 ani, România, fani festivaluri de muzică urbană",
      "desired_vibe": "Energic, dinamic, direct-to-camera",
      "target_keywords": ["festival", "beach please", "muzica", "energie", "nightlife"],
      "objectives": [
        "Awareness pe segmentul Gen Z înainte și în timpul festivalului",
        "Asociere naturală a produsului cu atmosfera de scenă"
      ],
      "brand_safety_notes": "Fără creatori asociați cu branduri concurente de băuturi energizante."
    },
    "creator_brief": {
      "execution_summary": "Filmează un Reel energic de 15-30s în care integrezi natural doza VoltEdge în pregătirea pentru festival.",
      "brief_5_points": [
        "1. Arată doza VoltEdge clar în primele 5 secunde ale clipului (minim 3s).",
        "2. Spune natural: 'Ne vedem la scena VoltEdge de la Beach, Please!'",
        "3. Păstrează un ritm dinamic, specific atmosferei de festival.",
        "4. Folosește descrierea și comentariul fixat din brief.",
        "5. Verifică fundalul: fără alte branduri de băuturi în cadru."
      ],
      "mandatory_rules": [
        "Doza VoltEdge Energy vizibilă clar în cadru minim 3 secunde",
        "Menționare verbală VoltEdge și Beach, Please!",
        "Marcaj legal #ad sau Parteneriat Plătit",
        "Mențiune @voltedge.ro în comentariul fixat / descriere",
        "Fără logo-uri de băuturi concurente în fundal"
      ],
      "caption_template": "Energie maximă înainte de show! Ne vedem la Beach, Please! #ad #BeachPlease",
      "pinned_comment_template": "Parteneriat plătit cu @voltedge.ro ⚡ Ne vedem la scena VoltEdge!"
    },
    "created_at": "2026-12-11T10:15:00Z"
  },
  "deliverables": [
    {
      "id": "del_001",
      "campaign_id": "cmp_voltedge_2026",
      "creator_id": "cr_001",
      "creator_name": "Alexia M.",
      "creator_handle": "@alexiamusic",
      "state": "BRIEFED",
      "assignment_data": {
        "publish_mode": "festival_page",
        "format": "Reel",
        "fee_eur": 3500,
        "match_score": 96,
        "match_reason": "Audiență 84% Gen Z, postări recente cu comentarii organice despre Beach, Please!."
      },
      "submission_data": null,
      "audit_result": null,
      "approval_data": null,
      "updated_at": "2026-12-11T10:15:00Z"
    }
  ]
}
```

## 4. Livrabile: Upload Draft, Audit Multimodal & Aprobare SHA-256

### `PATCH /api/deliverables/{deliverable_id}/assignment`

Permite Agenției să schimbe modul de publicare (`festival_page` vs. `creator_collab`), formatul sau onorariul unui livrabil.

**Request (`application/json`):**

```json
{
  "publish_mode": "creator_collab",
  "format": "Reel",
  "fee_eur": 3500
}
```

**Response (`200 OK`):** obiectul `deliverable` actualizat.

### `POST /api/deliverables/{deliverable_id}/audit`

Creatorul încarcă draftul video (`.mp4`), `caption_text` și `pinned_comment_text` (sau folosește `demo_variant` pentru testare 1-click). Salvează `submission_data`, rulează `compliance_auditor.py` (Gemini Multimodal), salvează `audit_result`, trece starea în `"AGENCY_REVIEW"` și scrie în `audit_logs`.

**Request (`multipart/form-data`):**

* `caption_text`: `string` (obligatoriu)
* `pinned_comment_text`: `string` (obligatoriu)
* `media_file`: `UploadFile` (`.mp4`, opțional dacă se trimite `demo_variant`)
* `demo_variant`: `"fail"` | `"pass"` (opțional — pentru 1-click demo)

**Response (`200 OK`):**

```json
{
  "deliverable_id": "del_001",
  "new_state": "AGENCY_REVIEW",
  "submission_data": {
    "draft_media_url": "/uploads/del_001.mp4",
    "caption_text": "Pregătită de Beach, Please!",
    "pinned_comment_text": "Ne vedem la mare!",
    "live_url": null
  },
  "audit_result": {
    "compliance_score": 42,
    "approved_for_brand": false,
    "summary": "Draftul nu respectă 2 reguli critice din brief și necesită refacere înainte de aprobare.",
    "findings": [
      {
        "rule": "Doza VoltEdge Energy vizibilă clar în cadru minim 3 secunde",
        "status": "FAIL",
        "timestamp": "00:04",
        "reason": "Doza apare parțial acoperită sub 1 secundă."
      },
      {
        "rule": "Mențiune @voltedge.ro în comentariul fixat / descriere",
        "status": "FAIL",
        "timestamp": "pinned_comment",
        "reason": "Lipsește tag-ul @voltedge.ro din comentariul fixat."
      }
    ]
  }
}
```

### `POST /api/deliverables/{deliverable_id}/approve`

Agenția aprobă livrabilul (generează hash criptografic `SHA-256` determinist și trece starea în `"APPROVED"`) sau cere modificări (`"request_changes"` → revine în `"DRAFT_UPLOADED"`). Scrie automat în `audit_logs`.

**Request (`application/json`):**

```json
{
  "action": "approve",
  "review_comment": "Audit trecut 96/100, aprobăm versiunea finală pentru publicare.",
  "live_url": null
}
```

*(Valori valide pentru `action`: `"approve"` | `"request_changes"`)*

**Response (`200 OK`):**

```json
{
  "deliverable_id": "del_001",
  "new_state": "APPROVED",
  "approval_data": {
    "approval_hash": "8f4b2e19c7a04d3b91a6e2d5c4f8a1b7e3c9d0a2f5b8e1c4d7a0b3e6f9c2a5d8",
    "approved_at": "2026-12-11T16:42:10Z",
    "review_comment": "Audit trecut 96/100, aprobăm versiunea finală pentru publicare."
  }
}
```

### `GET /api/deliverables/{deliverable_id}/logs`

Returnează istoricul complet de trasabilitate din `audit_logs` pentru livrabilul selectat.

**Response (`200 OK`):**

```json
{
  "logs": [
    {
      "id": "log_001",
      "deliverable_id": "del_001",
      "actor_role": "ai_auditor",
      "action": "AI_AUDIT_COMPLETED",
      "details": { "compliance_score": 96, "approved_for_brand": true },
      "created_at": "2026-12-11T16:35:00Z"
    }
  ]
}
```