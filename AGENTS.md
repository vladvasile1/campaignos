# AGENTS.md — CampaignOS (Hackstage 12H Sprint)

Acesta este fișierul master de memorie și reguli pentru **ambii agenți AI** din echipă (**Google Antigravity / Gemini** și **ChatGPT / Codex**).
**OBLIGATORIU:** Citește acest fișier, `contracts/api_contract.md` și `docs/STATUS.md` înainte de a scrie sau modifica orice linie de cod.

## 1. Contextul produsului (MVP 12H)

**CampaignOS** este un **Campaign & Talent OS intern** (2 ecrane principale: **Agenție** și **Creator**, comutate prin `RoleSwitcher`, fără login clasic):

1. **Onboarding & Roster:** Conectare live prin **Instagram OAuth Sandbox** (profil + postări + insights + comentarii salvate o singură dată în DB) + creatori demo pre-încărcați local (`roster_demo.json`).

2. **Brief Parser (2 Rezumate):** Un singur apel AI transformă brief-ul brut (PDF/text) în `agency_brief` (pentru Agenție & Matching) și `creator_brief` (trimis Creatorului & folosit la audit).

3. **Selecție în 2 Etape:**

   * **Etapa 1 (Determinist Python):** Filtru pe cifre (`avg_views`, `engagement_rate`, buget).

   * **Etapa 2 (Semantic AI):** Analizează postările + `sample_comments` și face ranking-ul creatorilor.

4. **Livrabile & Audit Multimodal:** Selector `publish_mode` (`"festival_page"` vs. `"creator_collab"`), upload draft `.mp4` + `caption_text` + `pinned_comment_text`, audit multimodal video/audio/text cu timestamp-uri (`MM:SS`) și aprobare finală sigilată cu hash criptografic `SHA-256`.

### Ce NU construim în MVP (Out of Scope)

* **NU** construi ecrane de Login/Register/JWT.

* **NU** construi Hub Public SEO (`/c/[slug]`), `seo_builder.py`, scrapere din link-uri publice sau TikTok OAuth.

* **Opționale** (doar dacă rămâne timp după finalizarea fluxului de bază): Portal Sponsor (`/p/[slug]`) și generator e-Factura XML.

## 2. Stack Tehnic & Infrastructură

* **Frontend (`apps/web/`):** Next.js (App Router) + **JavaScript pur (FĂRĂ TypeScript)** + Tailwind CSS.

* **Backend (`apps/api/`):** Python 3.11+ + FastAPI + SQLModel.

* **Bază de date:** **1 singur fișier SQLite (`data/campaign_os.db`)** — 5 tabele hybrid relational + JSON.

* **Infrastructură:** AWS EC2 + Docker Compose + **Nginx** (container reverse proxy cu SSL & `client_max_body_size 50M`) + **Cloudflare** pe domeniul **`https://app.w-digitalsolutions.ro`** (`/` → `web:3000`, `/api/*` și `/uploads/*` → `api:8000`) + `code-server`.

## 3. Împărțirea teritoriilor (ZERO conflicte Git)

* **Persoana 1 (Backend, DB, OAuth & Gemini Multimodal):** lucrează în `apps/api/` (cu excepția agentului de text alocat colegului, dacă este cazul).

* **Persoana 2 (Frontend UX + opțional 1 agent de text pe OpenAI):** lucrează în `apps/web/` și, dacă preia un agent de text (`brief_parser.py` sau `creator_matcher.py`), strict în fișierul respectiv din `apps/api/agents/`.

* **Fișiere comune (`AGENTS.md`, `contracts/api_contract.md`, `docs/STATUS.md`):** se modifică doar cu anunț scurt și `git push` imediat.

## 4. Schema Bazei de Date (`campaign_os.db` — 5 Tabele)

Toate coloanele și cheile din JSON respectă **strict `snake_case`**:

1. **`creators`**: `id`, `handle` *(UNIQUE)*, `name`, `is_oauth_live`, `profile_data` *(JSON)*, `created_at`

2. **`creator_posts`**: `id`, `creator_id` *(FK)*, `post_data` *(JSON)*

3. **`campaigns`**: `id`, `slug` *(UNIQUE)*, `brand_name`, `title`, `status`, `budget_eur`, `deadline_date`, `raw_brief_text`, `agency_brief` *(JSON)*, `creator_brief` *(JSON)*, `created_at`

4. **`deliverables`**: `id`, `campaign_id` *(FK)*, `creator_id` *(FK)*, `state`, `assignment_data` *(JSON)*, `submission_data` *(JSON)*, `audit_result` *(JSON)*, `approval_data` *(JSON)*, `updated_at`

5. **`audit_logs`**: `id`, `deliverable_id` *(FK)*, `actor_role`, `action`, `details` *(JSON)*, `created_at`

## 5. Reguli Non-Negociabile de Integrare

1. **Strict `snake_case` peste tot:** Nicio cheie JSON nu se redenumește în `camelCase` în Frontend (Next.js) sau Backend (FastAPI).

2. **Contract-First:** Nu redenumi și nu șterge câmpuri din `contracts/api_contract.md`. Se pot adăuga doar câmpuri opționale cu valoare default, actualizând mai întâi contractul.

3. **Single API Client în Frontend:** Nicio componentă React nu apelează `fetch()` direct. Toate cererile trec prin `apps/web/lib/api.js`, care respectă flag-ul `NEXT_PUBLIC_USE_MOCK=true|false` (citind din `apps/web/lib/mock_data.json`).

4. **Separare AI vs. Determinist:**

   * **AI (Google Gemini / OpenAI cu Structured Outputs):** strict pentru date nestructurate (`brief_parser.py`, `creator_enricher.py`, `creator_matcher.py`, `compliance_auditor.py`).

   * **Multi-Provider AI:** `compliance_auditor.py` folosește **exclusiv Google Gemini** (`google-genai` SDK, multimodal nativ pe `.mp4` + audio + text). Agenții de text pot folosi fie Gemini (`GEMINI_API_KEY`), fie OpenAI (`OPENAI_API_KEY`), respectând exact schemele Pydantic/JSON din contract.

   * **Cod determinist Python:** calcul metrici din `creator_posts`, filtrul Etapa 1, tranzițiile din `state_machine.py`, hash-ul `SHA-256` la aprobare și `POST /api/demo/reset`.

## 6. Enum-uri Oficiale (Exact strings)

* `campaigns.status`: `"DRAFT"` | `"MATCHING"` | `"ACTIVE"` | `"COMPLETED"`

* `deliverables.state`: `"BRIEFED"` | `"DRAFT_UPLOADED"` | `"AGENCY_REVIEW"` | `"APPROVED"` | `"PUBLISHED"`

* `deliverables.assignment_data.publish_mode`: `"festival_page"` | `"creator_collab"`

* `deliverables.audit_result.findings[].status`: `"PASS"` | `"WARN"` | `"FAIL"`

## 7. Workflow obligatoriu la fiecare task

1. Rulează `git pull` și verifică `docs/STATUS.md`.

2. Implementează strict în folderul tău respectând `contracts/api_contract.md`.

3. Adaugă 1 linie în `docs/STATUS.md` cu ora, rolul și ce ai finalizat, apoi fă `git push`.