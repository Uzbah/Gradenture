# backend/src/routers

> **Keep this file current.** If you add, remove, rename, or materially change any file in this folder, update this CLAUDE.md in the same change. A stale CLAUDE.md is worse than none.

One file per domain, each exporting `router`; `__init__.py` mounts them all under `/api/v1`. Routers only parse → call a service → return. No DB access here.

| File | Prefix | Auth | Notes |
|------|--------|------|-------|
| `auth.py` | `/auth` | mixed | register (10/h), login (20/h), logout, forgot/reset password, resend verification |
| `users.py` | `/users`, `/domains` | JWT (domains public) | `GET /users/me`, `PATCH /users/onboarding`, `POST /users/me/tour-seen` (10/min per user), `GET`/`POST /users/me/evaluation` (starting test; POST `EvaluationSchema`, 10/min per user), `GET /users/me/streak` (→ `activity_service`) |
| `questions.py` | `/questions` | list/get public | submit (5/h per user), resubmit (10/h), upvote (60/h), flag (10/h) |
| `reviews.py` | `/reviews` | list/get public | submit (5/h per user), resubmit (10/h), flag (10/h) |
| `companies.py` | `/companies` | list/get public | submit proposal (pending, 5/h), `/managed`, `/{id}/edit-request` (company manager, 10/h) |
| `applications.py` | `/applications` | JWT | CRUD on the caller's own rows |
| `prep.py` | `/prep` | JWT | roadmap topics + score; `POST /topics` add, `DELETE /topics?topic=` remove, `POST /topics/reset` (30/min, reset 10/min). `ToggleSchema` and `TopicSchema` (trimmed, 1–80 chars, `clean_text`) are inline here |
| `roadmaps.py` | `/roadmaps` | JWT | `GET /` (all roadmaps + caller's progress summary), `GET /{slug}`, `PUT /{slug}/progress` `{node_id, status: doing|done|null}` (60/min per user), `POST /{slug}/contributions` (`ContributionSchema`: propose a topic for a step, 10/hour per user → pending). `slug` path pattern `[a-z0-9-]{1,60}`; `ProgressSchema` inline |
| `feedback.py` | `/feedback` | JWT | `POST /` suggestion or bug report (10/h per user); body `FeedbackSchema` |
| `resume.py` | `/resume` | JWT | `POST /analyze` multipart upload (3/h per user). Plain `def` on purpose — it blocks for ~15 s; reads at most 5 MB + 1 byte |
| `mock.py` | `/mock` | JWT | `GET /` (roles + companies, quota, history), `POST /sessions` `{roadmap, company_id?}` (10/hour per user; 429 with `next_at` when the weekly quota is used), `GET /sessions/{id}`, `POST /sessions/{id}/answer` `{answer, skipped}` (20/min). Plain `def`: Gemini blocks |
| `sandbox.py` | `/sandbox` | JWT | `GET /problems` (all, title + level + caller's last edit), `GET /problems/{id}` (+ caller's attempt), `PUT /attempts/{problem_id}` autosave upsert (30/min per user) |
| `search.py` | `/search` | JWT | `GET /search/?q=&limit=` hybrid question search (30/min per user; `q` 2–200 chars after trimming — raw param capped at 1000; `limit` 1–50). Plain `def`: the query embedding blocks |
| `admin.py` | `/admin` | admin / super_admin | queue (incl. pending roadmap topics), `PATCH /contributions/{id}` (approve / reject a roadmap topic), `GET /questions/{id}/similar` (likely duplicates, read-only), moderate, companies (CRUD, merge, managers), flags, feedback (`GET /feedback?status=open|resolved`, `PATCH /feedback/{id}`), issues (`GET /issues?status=open|resolved`, `PATCH /issues/{id}`), `GET /health`, users (role, warn, suspend) |

Rate limits need `request: Request` as the first parameter (slowapi requirement). Add `@limiter.limit` to any new write endpoint. Type every id path param and id query filter as `UUIDStr` (`schemas/common.py`) so malformed ids are a 400, not a Postgres 500.
