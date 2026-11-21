# Gradenture — repo root

> **Keep this file current.** If you add, remove, rename, or materially change any file in this folder, update this CLAUDE.md in the same change. A stale CLAUDE.md is worse than none.

Monorepo for Gradenture: interview prep + job-application tracker for students in Pakistan/South Asia. Three parts, each with its own CLAUDE.md:

| Folder | What lives there | Read next |
|--------|------------------|-----------|
| `backend/` | FastAPI API (`/api/v1`), serves the built frontend in prod | `backend/CLAUDE.md` |
| `frontend/` | React 18 + Vite + TypeScript SPA | `frontend/CLAUDE.md` |
| `supabase/` | SQL migrations = the schema and RLS source of truth | `supabase/CLAUDE.md` |
| `docs/` | PRDs and implementation plans for features not built yet. `search-prd.md` (what and why) + `search-implementation.md` (how): hybrid (keyword + pgvector) question search and admin duplicate check. Delete a plan once its feature has landed and the folder CLAUDE.md files describe it; keep the PRD as the record of intent. | — |

## Files in this folder

- `README.md` — human setup guide (Supabase project, env vars, run, Docker). Keep it and this file in sync.
- `Dockerfile` — production image: builds `frontend/dist`, bakes it into the backend image, one container on port 3001.
- `docker-compose.yml` — dev stack: backend (uvicorn --reload) + frontend (Vite HMR), source bind-mounted. Supabase is hosted, not a container.
- `.dockerignore` — excludes `.env`, `node_modules`, venvs, `dist`, `supabase/` from the prod build context.
- `.gitignore` — `.env*`, deps, build output, `*.tsbuildinfo`.

## Invariants (never break)

- Nothing user-submitted is public until an admin approves it (`pending → approved | rejected | needs_edit`).
- The backend uses the Supabase **service-role** key, so RLS is bypassed for API calls; every authorization check lives in `backend/src`. RLS still matters because the anon key is public by design: client policies are read-only (see `supabase/migrations/CLAUDE.md`).
- Secrets only in `backend/.env` / `frontend/.env` (gitignored, dockerignored). Never commit them.

## Status

The dev Supabase project (`bbwoasmiqxuasjokmrpe`) is live; earlier notes calling it deleted were wrong. Migrations are applied by hand in the SQL editor (see `supabase/CLAUDE.md`). Free-tier projects pause after 7 idle days, so restore it from the dashboard if DNS fails. No pytest suite yet: `backend/check_validation.py` runs offline, and five smoke scripts in `backend/` run against a live dev server.
