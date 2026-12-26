# Gradenture

Interview prep and job application platform for university students and fresh graduates in Pakistan/South Asia.

## Stack

- **Backend:** FastAPI + Python
- **Frontend:** React 18 + Vite + TypeScript, Radix Themes UI
- **Database:** Supabase (Postgres + Auth)
- **AI:** Gemini via `google-genai` (resume analyzer: `GEMINI_MODEL`, default `gemini-3.6-flash`; mock interviews: `MOCK_MODEL`, default `gemini-3.5-flash-lite`, falling back to `GEMINI_MODEL`; question search embeddings: `GEMINI_EMBED_MODEL`, default `gemini-embedding-001`)

## Before anything: Supabase setup

The dev project is `bbwoasmiqxuasjokmrpe` (live). For a fresh environment:

1. Create a project at [supabase.com](https://supabase.com)
2. Run all migrations in `supabase/migrations/` in filename order by pasting each into the SQL editor (`supabase db push` needs `supabase migration repair` first; see `supabase/CLAUDE.md`)
3. Fill in `backend/.env` and `frontend/.env` (keys below)
4. Auth → URL Configuration: add `http://localhost:5173/reset-password` and `http://localhost:5173/auth/callback` (or the same paths on `<APP_URL>` in prod) as redirect URLs
   - Optional, **Sign in with Google**: in Google Cloud Console create an OAuth client (Web application) with the authorized redirect URI `https://<project>.supabase.co/auth/v1/callback` (consent screen: External, scopes email/profile/openid, then Publish), and paste its client ID and secret into Supabase → Authentication → Providers → Google. To publish the consent screen (Google Auth Platform → Branding), use `<APP_URL>/privacy` and `<APP_URL>/terms` as the policy links and add both your app domain and `<project>.supabase.co` as authorized domains; leave the logo empty to skip brand verification. The button shows whenever `VITE_SUPABASE_URL` is set; the secret lives only in Supabase.
5. Create your first super admin — register through the app, then in the SQL editor:
   ```sql
   UPDATE public.users SET role = 'super_admin' WHERE email = 'you@example.com';
   ```

> Free-tier Supabase projects **pause after 7 days without activity**. If the
> app suddenly can't reach the database (DNS errors, `getaddrinfo failed`), open
> the Supabase dashboard and click **Restore project**.

## 🚀 Quick start: run everything with one command

Needs [Docker Desktop](https://www.docker.com/products/docker-desktop/) running,
plus `backend/.env` and `frontend/.env` filled in (copy each folder's
`.env.example`, see the setup sections below for the keys).

```powershell
docker compose up --build
```

| What | URL |
|------|-----|
| App (frontend) | http://localhost:5173 |
| API | http://localhost:3001/api/v1 |
| API docs (Swagger) | http://localhost:3001/docs |

- **Edits reload live**: the source folders are mounted into the containers, so
  saving a file restarts the backend / hot-reloads the page. No rebuild needed.
- **Rebuild only when dependencies change**: use `--build` after editing
  `backend/requirements.txt` or `frontend/package.json`; otherwise plain
  `docker compose up` starts in seconds.
- **Run in the background**: `docker compose up -d`, then `docker compose logs -f`
  to watch output.
- **Stop**: `Ctrl+C` (or `docker compose down` if started with `-d`).
- **"Port is already allocated"**: a backend or frontend you started by hand is
  still running. Stop it (`netstat -ano | findstr ":3001 :5173"` shows the PID).

Prefer running without Docker? Follow the two setup sections below and use two
terminals: one for the backend, one for the frontend.

## Backend setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Activate it (`.\.venv\Scripts\Activate.ps1`) in every new terminal before
`python main.py` or `python check_validation.py`. If PowerShell blocks the
script, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.

Copy `.env.example` to `.env` and fill in:

```
SUPABASE_URL=                # Project Settings → API
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_JWT_SECRET=         # Project Settings → API → JWT
APP_URL=http://localhost:5173  # frontend origin; password-reset emails link to $APP_URL/reset-password
SMTP_PASS=                   # Resend API key (optional — emails are skipped until set)
GEMINI_API_KEY=              # aistudio.google.com (resume analyzer; meaning-based search — without it search is keyword-only)
GEMINI_MODEL=                # optional, default gemini-3.6-flash
MOCK_MODEL=                  # optional, mock interview grading, default gemini-3.5-flash-lite (GEMINI_MODEL is its backup)
GEMINI_EMBED_MODEL=          # optional, default gemini-embedding-001 (changing it: scripts/embed_questions.py --commit --all)
FORWARDED_ALLOW_IPS=         # optional: reverse-proxy IP(s), so rate limits see real client IPs
```

```powershell
python main.py
```

- API: http://localhost:3001/api/v1
- Swagger UI: http://localhost:3001/docs
- Offline checks (no server/DB): `python check_validation.py`

## Frontend setup

```powershell
cd frontend
npm install
```

Copy `.env.example` to `.env` and fill in:

```
VITE_SUPABASE_URL=           # https://<project>.supabase.co, for "Continue with Google" (empty = button hidden)
VITE_SUPABASE_ANON_KEY=      # currently unused
VITE_API_BASE_URL=http://localhost:3001/api/v1
VITE_POSTHOG_KEY=            # optional: PostHog project API key (phc_...); empty = analytics off
VITE_POSTHOG_HOST=           # https://us.i.posthog.com or https://eu.i.posthog.com
```

```powershell
npm run dev    # http://localhost:5173
```

## Serving frontend from backend (prod)

```powershell
cd frontend; npm run build
cd ..\backend; python main.py   # serves both on :3001
```

`frontend/dist` is auto-detected — if present, FastAPI serves it at `/`. No CORS needed in prod
(`frontend/.env.production`, committed, sets `VITE_API_BASE_URL=/api/v1`).
Set `APP_URL` in `backend/.env` to the public origin so password-reset links land on it.

## Docker

Supabase is a hosted service, not a container here — you still need a Supabase
project and `backend/.env` / `frontend/.env` filled in (see above) before
running either of these.

### Development (hot reload, two containers)

`docker-compose.yml` is the one-command dev stack described in
[Quick start](#-quick-start-run-everything-with-one-command). Details:

- The frontend waits for the backend's health check (`/api/v1` answering)
  before it starts.
- File watching uses polling (`WATCHFILES_FORCE_POLLING`, `CHOKIDAR_USEPOLLING`)
  because Windows bind mounts don't forward file-change events into containers;
  without it, hot reload silently stops working.
- The containers keep their own Linux `node_modules` and Python packages;
  your Windows `node_modules` and `.venv` are hidden from them (and keeping
  `.venv` out cuts the backend's file polling from ~9k files to ~140).

### Production (single container)

The root `Dockerfile` multi-stage builds the frontend and bakes the static
files into the backend image, matching the "serving frontend from backend"
setup above — one container, one process, port 3001:

```bash
docker build -t gradenture .
docker run -p 3001:3001 --env-file backend/.env gradenture
```

## Free hosting: Vercel (frontend) + Render (backend)

Pages load instantly from Vercel's CDN; only API calls wait if Render's free
instance is asleep. Supabase stays where it is.

1. **Render** → New → Web Service → this repo. Root directory `backend`,
   runtime Docker (`backend/Dockerfile`), instance type Free, health check
   path `/api/v1`. Environment:
   ```
   SUPABASE_URL  SUPABASE_SERVICE_ROLE_KEY  SUPABASE_JWT_SECRET  GEMINI_API_KEY
   NODE_ENV=production
   FORWARDED_ALLOW_IPS=*                       # real client IPs for rate limits
   APP_URL=https://<app>.vercel.app
   CORS_ORIGINS=https://<app>.vercel.app       # comma-separated if several
   ```
   Render sets `PORT`; `main.py` reads it.
2. **Vercel** → Add New → Project → this repo. Root directory `frontend`,
   framework Vite. Environment: `VITE_API_BASE_URL=https://<api>.onrender.com/api/v1`
   (overrides `.env.production`), `VITE_SUPABASE_URL` for Google sign-in, plus `VITE_POSTHOG_KEY` / `VITE_POSTHOG_HOST` to turn on
   PostHog (page views, web vitals, frontend errors, session replay). `frontend/vercel.json` sends every route to
   `index.html` so deep links and refreshes work.
3. **Supabase** → Authentication → URL Configuration: Site URL
   `https://<app>.vercel.app`; add `https://<app>.vercel.app/reset-password` and
   `https://<app>.vercel.app/auth/callback` to Redirect URLs.
4. **Keep it awake**: a free cron-job.org / UptimeRobot check on
   `https://<api>.onrender.com/api/v1/domains` every 10 minutes keeps Render
   from sleeping (one always-on service fits the 750 free hours/month) and
   touches the database so Supabase never hits its 7-day pause.

The landing page's QR code (`frontend/public/install-qr.svg`) encodes
`https://gradenture-xi.vercel.app/install`. If the site moves to another address,
regenerate it: `pip install segno`, then
`segno "https://<new address>/install" --error m --border 4 --light white --no-size --output frontend/public/install-qr.svg`.

Free-tier caveats: Vercel Hobby is non-commercial only; Render free has 512 MB
RAM and restarts on each deploy (in-memory rate limits reset).

## Features

- **Auth & onboarding** — email/password + verification, forgot/reset password, domain/skill/goal/university wizard, an optional starting test that suggests a level and first topics, then a one-time animated welcome tour of each section (replay from Profile)
- **Community intel** — crowd-sourced interview questions and company reviews, filterable by domain/company/difficulty/type, upvotes, flagging, anonymous submissions; everything gated behind admin moderation
- **Opportunity tracker** — 5-column kanban (Applied / Interview / Offer / Rejected / Closed)
- **Interview prep** — per-domain topic roadmaps with a preparedness score (progress ring), and a daily streak on the dashboard
- **AI resume analyzer** — PDF/DOCX upload + optional job description → score, strengths, weaknesses, keyword gaps (3/hr)
- **Phone app without app stores** — the site installs on Android and iPhone from `/install` (QR code on the landing page); needs an internet connection
- **Admin panel** — moderation queue (approve / reject / request edit), user management, role assignment (super admin), issues log + health checks (super admins get emailed about new issues)

Remaining work and known gaps are tracked in [backend/CLAUDE.md](backend/CLAUDE.md) and
[frontend/CLAUDE.md](frontend/CLAUDE.md).

## Project layout

```
backend/
├── main.py                  # FastAPI entry point + static file mount
├── requirements.txt
├── CLAUDE.md                # conventions + remaining backend work
└── src/
    ├── routers/             # HTTP routes (thin)
    ├── services/            # Business logic + Supabase queries
    ├── dependencies/        # Auth (JWT), rate limiting, exceptions
    ├── schemas/             # Pydantic models
    ├── config/              # Supabase client
    └── utils/               # Sanitization
frontend/
├── CLAUDE.md                # conventions + remaining frontend work
├── src/
│   ├── App.tsx              # Routes, nav, auth/onboarding guards
│   ├── pwa.ts               # Install as an app (see frontend/CLAUDE.md)
│   ├── api.ts               # Fetch wrapper + shared types
│   ├── auth.tsx             # Auth context
│   ├── lookups.ts           # Domain/company id→name lookups
│   ├── index.css            # All styling
│   └── pages/               # One file per route
└── .env.production          # VITE_API_BASE_URL=/api/v1 (used on npm run build)
supabase/migrations/         # SQL migrations (run in filename order)
```

## API endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/v1/auth/register` | — | Register |
| POST | `/api/v1/auth/login` | — | Login |
| POST | `/api/v1/auth/forgot-password` | — | Send reset email |
| POST | `/api/v1/auth/reset-password` | JWT | Set new password (`current_password` required unless using a recovery link) |
| POST | `/api/v1/auth/refresh` | — | Swap refresh token for a new session |
| GET | `/api/v1/users/me` | JWT | Current user |
| GET | `/api/v1/users/me/submissions` | JWT | Own questions + reviews, all statuses |
| POST | `/api/v1/users/me/tour-seen` | JWT | Mark the welcome tour as seen |
| GET | `/api/v1/users/me/streak` | JWT | Daily streak: current, best, this week (any write counts) |
| GET/POST | `/api/v1/users/me/evaluation` | JWT | Optional starting test: questions / graded result |
| PATCH | `/api/v1/users/onboarding` | JWT | Complete onboarding |
| GET | `/api/v1/domains` | — | List domains |
| GET | `/api/v1/questions` | — | List approved questions (filters) |
| POST | `/api/v1/questions` | JWT | Submit question (5/hr) |
| POST | `/api/v1/questions/:id/upvote` | JWT | Toggle upvote, approved only (60/hr) |
| PATCH | `/api/v1/questions/:id` | JWT (owner) | Edit + resubmit a `needs_edit` question |
| POST | `/api/v1/questions/:id/flag` | JWT | Flag question |
| GET | `/api/v1/reviews` | — | List approved reviews |
| POST | `/api/v1/reviews` | JWT | Submit review (5/hr) |
| PATCH | `/api/v1/reviews/:id` | JWT (owner) | Edit + resubmit a `needs_edit` review |
| POST | `/api/v1/reviews/:id/flag` | JWT | Flag review |
| GET | `/api/v1/companies` | — | List approved companies |
| POST | `/api/v1/companies` | JWT | Submit company (pending, 5/hr) |
| GET/POST | `/api/v1/applications` | JWT | List / create applications |
| PATCH/DELETE | `/api/v1/applications/:id` | JWT | Update / delete application |
| GET | `/api/v1/prep` | JWT | Prep topics + preparedness score |
| PATCH | `/api/v1/prep` | JWT | Toggle topic completion |
| POST | `/api/v1/resume/analyze` | JWT | AI resume analysis (3/hr) |
| GET | `/api/v1/admin/queue` | Admin | Moderation queue |
| PATCH | `/api/v1/admin/questions/:id` | Admin | Moderate question |
| PATCH | `/api/v1/admin/reviews/:id` | Admin | Moderate review |
| PATCH | `/api/v1/admin/companies/:id` | Admin | Approve company |
| GET | `/api/v1/admin/users` | Admin | List users |
| PATCH | `/api/v1/admin/users/:id/role` | Super admin | Update role |
| PATCH | `/api/v1/admin/users/:id/suspend` | Admin (super admin for admin targets) | Suspend user |
| GET | `/api/v1/admin/issues?status=` | Admin | Platform issues log (grouped backend warnings/errors) |
| PATCH | `/api/v1/admin/issues/:id` | Admin | Resolve / reopen an issue |
| GET | `/api/v1/admin/health` | Admin | Health checks (keys, search index, queue age, flags) |
