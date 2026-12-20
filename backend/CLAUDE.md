# Gradenture Backend — CLAUDE.md

> **Keep this file current.** If you add, remove, rename, or materially change any file in this folder (or its subfolder layout), update this CLAUDE.md in the same change. A stale CLAUDE.md is worse than none.

FastAPI + Supabase (Postgres) backend. Entry point `main.py`, serves the API at
`/api/v1` and the built frontend (`../frontend/dist`) at `/` when it exists.

## Layout

```
main.py                 # FastAPI app, CORS, exception handlers, static mount
src/
├── routers/            # HTTP routes (thin — delegate to services)
├── services/           # Business logic + Supabase queries
├── schemas/            # Pydantic request models (common.py: UUIDStr, HttpUrlStr, DateStr, MonthStr)
├── dependencies/       # auth.py (JWT), rate_limit.py, exceptions.py
├── config/supabase.py  # Supabase client (service role key)
├── roadmaps/           # role roadmap content, one reviewed <slug>.json per role (validated at startup)
└── utils/sanitize.py   # clean_text(): strips control chars (no HTML stripping)
check_validation.py     # offline checks (no server/DB): python check_validation.py
scripts/
├── ingest_questions.py # CSV → question_bank importer (dry run by default; --commit --actor <admin email>; embeds the new rows after commit)
├── embed_questions.py  # search embeddings backfill (dry run by default; --commit, --all re-embeds; 90 texts/min)
├── send_deadline_reminders.py # T-7 / T-1 application deadline emails; schedule once a day
└── data/               # reviewed import CSVs; file stem = `source` tag (undo: DELETE ... WHERE source = stem)
```

`main.py` also: a `lifespan` that calls `issues_service.install()` at server start (not at import, so `check_validation.py` never writes to the DB), `catch_unhandled` middleware (registered before CORS, so unhandled 500s keep CORS headers and the browser shows the error instead of "Failed to fetch"), CORS from `CORS_ORIGINS` (comma-separated; `localhost:5173` added
in development), and `SPAStaticFiles` serving `../frontend/dist` with an
`index.html` fallback for client routes (API paths and missing files still 404).

Conventions: routers never touch the DB directly; all responses are
`{"data": ...}` or `{"message": ...}`; errors raise `AppError(status, {"error": msg})`;
user-submitted text goes through `clean_text()` before insert.

## Setup

The dev Supabase project is `bbwoasmiqxuasjokmrpe.supabase.co` (live; earlier
notes calling it deleted were wrong). Migrations were applied by hand in the SQL
editor, so the CLI's history is empty — see `supabase/CLAUDE.md` before using
`supabase db push`. To set up a fresh environment:

1. Create a project at supabase.com (or use the one above)
2. Update `.env`: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
   (Project Settings → API / JWT)
3. Run all migrations in `../supabase/migrations/` in filename order
   (`supabase db push` or paste into the SQL editor):
   - `..._initial_schema.sql` — domains, users, RLS
   - `..._remaining_tables.sql` — companies, questions, reviews, upvotes, flags, applications, prep_progress
   - `..._upvote_functions.sql` — `increment_upvotes` / `decrement_upvotes` RPCs
   - `..._admin_audit_log.sql` — audit log + `users.suspended_at`
   - `..._company_admins.sql` — company managers + profile edit requests
   - `..._question_bank.sql` — curated `question_bank` + UI/UX and QA domains
   - `20261017..._rls_lockdown.sql` — clients read-only; drops old upvote RPCs
   - `20261017..._toggle_upvote.sql` — atomic `toggle_upvote(qid, uid)` RPC
   - `20261017..._integrity_and_indexes.sql` — one open flag per user, deletable
     users, `companies.submitted_by`, list indexes
   - `20261018..._design_sandbox.sql` — `design_problems`, `design_attempts`
   - `20261018..._design_problems_seed.sql` — 20 system design problems
   - `20261018..._user_full_name.sql` — `users.full_name`
   - `20261121..._question_search.sql` + `20261121..._search_relevance.sql` — pgvector `embedding` columns, `search_questions` /
     `similar_questions` RPCs (hybrid search + admin duplicate check)
   - `20261122..._prep_topic_overrides.sql` — personal roadmap add/remove
   - `20261129..._roadmap_progress.sql` — per-user status on role roadmap topics
   - `20261130..._feedback.sql` — suggestions and bug reports to the developers
   - `20261205..._platform_issues.sql` — admin-only issues log + `record_platform_issue` RPC
   - `20261206..._user_tour_seen.sql` — `users.tour_seen_at` for the one-time welcome tour
   - `20261212..._user_activity.sql` — one row per active day per user (dashboard streak)
   - `20261212..._roadmap_contributions.sql` — user-proposed roadmap topics (admin-moderated) + audit types for feedback/issue/roadmap topics
   - `20261213..._mock_interviews.sql` — AI mock interview sessions and their question/answer turns
   - `20261220..._user_evaluation.sql` — `users.evaluation`, result of the optional starting test
   Then `python scripts/embed_questions.py --commit` to index existing questions
   (needs `GEMINI_API_KEY`; without it search is keyword-only).
4. Supabase Auth → URL Configuration: add `<APP_URL>/reset-password`
   (dev: `http://localhost:5173/reset-password`) as a redirect URL. Forgot-password
   emails send `redirect_to` there; set `APP_URL` in `.env` for other hosts.
5. Optional keys in `.env`:
   - `SMTP_PASS` — Resend API key (email notifications and issue alerts, see below)
   - `GEMINI_API_KEY` — aistudio.google.com (required for `/resume/analyze`)
   - `GEMINI_MODEL` — defaults to `gemini-3.6-flash` (2.0 Flash was shut down 2026-06-01)
   - `MOCK_MODEL` — mock interview grading, defaults to `gemini-3.5-flash-lite` (~1 s a call; `GEMINI_MODEL` is the backup); `MOCK_THINKING_LEVEL` defaults to `LOW`
   - `GEMINI_EMBED_MODEL` — search embeddings, defaults to `gemini-embedding-001` (768 dims).
     Free tier: 100 embedded texts/min per project, shared app-wide; past it search is keyword-only
   - `FORWARDED_ALLOW_IPS` — proxy IP(s) behind a reverse proxy, so rate limits see real client IPs
6. First super admin: register a user, then in SQL editor:
   `UPDATE public.users SET role = 'super_admin' WHERE email = '...';`
   and mirror it: `select auth.uid()` metadata via
   `PATCH /admin/users/:id/role` afterwards handles others.

Run: `pip install -r requirements.txt` then `python main.py` (port 3001,
auto-reload when `NODE_ENV=development`). Swagger: `/docs`.

## Implemented

Auth (register/login/logout/forgot/reset, email verification, `POST /auth/refresh`
session refresh; Google sign-in goes straight to Supabase Auth from the browser, and the first `GET /users/me` creates the `public.users` row), onboarding (also the profile update), `GET /users/me/submissions`
(own content in every status), `POST /users/me/tour-seen` (welcome tour done), optional starting test (`GET`/`POST /users/me/evaluation`: 3 situation questions, target role where the field has several roadmaps, 5 knowledge questions for Data Science & AI, Software Engineering and QA; sets `skill_level` and `users.evaluation`), daily streak (`GET /users/me/streak`; any signed-in write marks the day active, recorded in `get_current_user`), questions (submit/list/filter/upvote/flag,
owner resubmit `PATCH /questions/:id` when `needs_edit`), reviews (same resubmit), companies (user-submitted,
admin-approved), applications tracker, prep roadmaps + preparedness score
(`/prep`), role roadmaps (`/roadmaps`: sectioned topics with priority, resources and a
weighted readiness score; content in `src/roadmaps/*.json`, progress in `roadmap_progress`; users propose topics via `POST /roadmaps/:slug/contributions`, admins approve them in the queue and approved ones are merged into the graph at read time), curated question bank (`GET /prep/questions`, filters +
full-text `q`; filled by `scripts/ingest_questions.py`), AI resume analyzer (`google-genai`, `GEMINI_MODEL`), hybrid question search (`GET /search/`: keyword + Gemini embeddings over approved community + bank questions, see `docs/search-prd.md`), admin moderation queue,
user/role management, rate limiting, JWT verification (HS256 + JWKS),
feedback to the developers (`POST /feedback/`: suggestion or bug report + the page it was sent from;
admins read and resolve it at `/admin/feedback`), admin-only issues log (every backend WARNING+ log grouped into `platform_issues`, `/admin/issues`; super admins emailed on new/reopened/spiking issues; `/admin/health` checks for silent problems), AI mock interviews (`/mock`: 5 bank questions for a role roadmap, optionally one company, topped up from must-know topics; specialisation roadmaps skip the bank and use only their own topics; at most one AI follow-up per question; each answer graded by Gemini against its roadmap topic; report with strong/weak topics; 3 free sessions per rolling 7 days, admins unlimited), system design sandbox (`/sandbox`: curated problem list with derived experience
level, problem detail, private Excalidraw attempts autosaved per problem).

Email (`services/email_service.py`, Resend SMTP): submission receipts, every
moderation decision (with the note), company-edit decisions, warn, suspend,
platform issue alerts to super admins, and deadline reminders via the script. Sends run on a background thread; with
`SMTP_PASS` empty they are skipped and logged, never fatal.

User-session auth calls (sign-up, sign-in, refresh, resend, reset email) go
through `config.supabase.auth_client()`, a throwaway client — never the shared
service-role `supabase`, whose auth header supabase-py would otherwise swap to
the user's JWT on sign-in/refresh.

## Remaining (PRD features not yet built)

- **In-app notifications** — email only; no notifications table/bell yet.
  No 14-day stale-application nudge yet (same shape as the reminder script).
- **Admin analytics dashboard** (PRD 5.3.6) — no endpoint for submissions/day,
  approval rates, top contributors.
- **Timed suspensions** (PRD 5.3.4) — `suspend_user` is a permanent ban
  (`876600h`); no 1/7/30-day options. Unsuspend exists.
- **Company management** (PRD 5.3.5) — no verified badge. Pending companies
  appear in `/admin/queue`; admin create/edit/merge and per-company managers
  are done. Logo is a URL field, not an upload (no Supabase Storage yet).
- **Roadmaps in DB** — default prep topics are a static dict in
  `services/prep_service.py` (`ponytail:` comment there); role roadmaps are
  JSON files in `src/roadmaps/` (QA Engineer; AI Engineer plus its specialisations Agentic AI Engineer and Computer Vision Engineer, all shown as "your field" to Data Science & AI users; DevOps Engineer (AWS), a specialisation in Software Engineering, which has no main roadmap yet). Move both to admin-curated
  tables when content needs editing without a deploy. Users can already
  add/remove topics on their own prep checklist (`prep_topic_overrides`).
  The dashboard preparedness score still comes from the prep checklist, not
  the role roadmap; merge them once students have used the roadmap.
- **Sandbox follow-ups** (agreed, not built): AI-generated problems and AI review
  of a drawing (reuse the Gemini client in `resume_service.py`); admin UI for
  `design_problems` (today: add rows by migration).
- **Mock interview follow-ups** (agreed, not built): voice answers, resume-based and behavioural (STAR) questions, retrying weak questions later, a shareable scorecard, premium beyond the weekly free quota.
- **Starting test** — the other seven fields have no knowledge questions yet (`KNOWLEDGE` in `services/evaluation_service.py`); add them once someone who knows the field has reviewed them.
- **Phase 2**: mentorship, leaderboard,
  curated internship listings, Supabase Realtime queue updates.
- **Tests** — no pytest suite. `check_validation.py` runs offline (schemas,
  id/URL/date validation, admin-discipline and password-change guards, rate-limit
  keying, embedding/search fallbacks and caching, admin column whitelist, issues log grouping/scrubbing/no-loop/alert rules, auth on tour-seen, starting test content / grading / only the caller's row, streak maths and once-a-day activity recording, roadmap contribution placement/validation, mock interview question picking / grade clamping / report / answer validation / backup-model failover, auth on `/mock`). Five end-to-end smoke scripts run against a live dev server: `smoke_admin.py` (moderation, flags, users),
  `smoke_companies.py` (admin company CRUD + merge), `smoke_managers.py`
  (per-company RBAC and queued profile edits), `smoke_profile.py` (real login,
  token refresh, My submissions, needs_edit → resubmit), `smoke_search.py` (hybrid search: paraphrase + keyword hits,
  pending never searchable, noise and weak one-common-word queries → 0 results (also via the
  keyword-only RPC path), warm-latency p50/p95 reported (`SEARCH_P95_MS=800` enforces it), duplicate check ≥ 0.95, no vector columns in responses,
  re-embed on text resubmit; needs `GEMINI_API_KEY` and embeddings backfilled).
