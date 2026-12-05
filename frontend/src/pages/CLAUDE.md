# frontend/src/pages

> **Keep this file current.** If you add, remove, rename, or materially change any file in this folder, update this CLAUDE.md in the same change. A stale CLAUDE.md is worse than none.

One file per route; forms are inlined as local components in the same file. Pattern: `useState` + `api()` calls, errors shown via `<Notice error={err.message}>`, optimistic update then reconcile. Create forms (question, review, application, admin company) open in a `FormDialog`; tabs are Radix `Tabs`.

| File | Route | Auth | Talks to |
|------|-------|------|----------|
| `Landing.tsx` | `/` (logged out only) | public | none. Mintlify-style framed page: full-width bands split by hairlines, `.l-wrap` column with vertical rails; announcement chip, hero with `AppPreview` (static app slice in a complete window that fits its column; mini sidebar hidden on phones), floating cards around the preview, facts cells, six alternating feature rows (`Feature`: copy + checklist one side, CSS-animated illustration on a dotted `.l-stage` the other; `flip` swaps sides) that fade up via an IntersectionObserver adding `.in` to `.reveal` (illustration animations only run under `.in`; `--i` staggers items; reduced motion shows the end state), two-tone statement band, numbered steps, lime CTA, footer. Every CTA goes to `/login` or `/register`. Rendered by `Layout` in `App.tsx` when there is no user and the path is `/`. Facts only (no invented user counts). The feature illustrations (`QuestionsArt`, `PrepArt`, `SandboxArt`, `TrackerArt`, `ResumeArt`) are exported for the welcome tour. Styles: `l-*`, `lp-*`, `art-*`, `a-in`/`a-pop`, `reveal` in `index.css`. |
| `Login.tsx` | `/login` | public | `/auth/login`, `/auth/resend-verification` |
| `Register.tsx` | `/register` | public | `/auth/register` |
| `ForgotPassword.tsx` | `/forgot-password` | public | `/auth/forgot-password` |
| `ResetPassword.tsx` | `/reset-password` | recovery token from URL hash | `/auth/reset-password` |
| `Onboarding.tsx` | `/onboarding` | JWT | `/domains`, `/users/onboarding` |
| `Dashboard.tsx` | `/` | JWT | stats; interview prep (link card to the user's role roadmap when `GET /roadmaps/` has one with `yours`; local `ProgressRing`, roadmap checklist via `PATCH /prep/`; add a topic, remove any topic (× on row hover, always visible on touch), "Yours" badge on added ones, reset with confirm via `/prep/topics*`; domain practice questions — 5 shown, "Show all"); latest questions; quick actions. `/prep` redirects here. |
| `Roadmaps.tsx` | `/roadmaps/:slug?` | JWT | `/roadmaps/` list (progress per roadmap, "Your field" badge); `/roadmaps/<slug>`: readiness bar + legend, numbered sections (`rm-section` rail) of topic chips (`rm-node`: border = priority, mark/fill = status). A chip opens a `FormDialog` (summary, subtopics, resources via `safeUrl`, `SegmentedControl` status → `PUT /roadmaps/:slug/progress`, optimistic then reconcile, reload on error; a failed page load shows `LoadError` with Try again; "Practise interview questions" → `/search?q=<node.search ?? title>`). |
| `Search.tsx` | `/search?q=` | JWT | `GET /search/` results for the global bar in `App.tsx`; query lives in the URL; ignores stale responses; empty / short-query / error states |
| `Questions.tsx` | `/questions` | JWT | list/filter/submit/upvote/flag + inline "add company" |
| `Reviews.tsx` | `/reviews` | JWT | list/filter/submit/flag |
| `Companies.tsx` | `/companies` | JWT | paginated registry with search |
| `CompanyProfile.tsx` | `/companies/:companyId` | JWT | company + its questions/reviews; managers get a "propose changes" form → `/edit-request` |
| `Applications.tsx` | `/applications` | JWT | 5-column kanban, move via `Choice`, delete (confirm dialog) |
| `Sandbox.tsx` | `/sandbox/:problemId?` | JWT | One route, three views: list (title + level, level filter, "In progress" marker), `/sandbox/<id>` (brief + board, saved via `PUT /sandbox/attempts/:id`), `/sandbox/practice` (blank board saved to `localStorage["sandbox-practice"]`, `ponytail:` browser-only). Lazy-loaded in `App.tsx` (Excalidraw ~1 MB). Shared `Board` autosaves 2.5 s after the last real edit and flushes on unmount; `BLOCKS` = library building blocks. Excalidraw accent re-pointed to lime in `index.css` (`.design-board`). |
| `Resume.tsx` | `/resume` | JWT | multipart upload → `/resume/analyze` |
| `Profile.tsx` | `/profile` | JWT | My submissions + resubmit, profile details (`/users/onboarding`), password change (needs current password); "Take the tour again" link → `/?tour=1` |
| `Admin.tsx` | `/admin` | admin (API-enforced) | tabs: feedback (`FeedbackInbox`: open/resolved filter, sender + page, Mark resolved / Reopen, Reply by email), issues (`Issues`: health checks card from `GET /admin/health`, then open/resolved backend issues with level, source, count, first/last seen, collapsible stack trace, Mark resolved / Reopen), queue (questions/reviews/companies/profile edits; each pending question has a "Check for duplicates" button → `GET /admin/questions/:id/similar`, fetched on click), flags, companies (CRUD/merge/managers), users (role = super_admin only; suspend — plain admins only see it on plain users) |

Flag reasons (min 5 chars) and moderation notes (required for reject / request-edit) use `ReasonDialog`; destructive actions (delete, suspend) use `ConfirmDialog`; company merge picks its target in a dialog. `website` / `job_url` are rendered as `<a href={safeUrl(...)} target="_blank" rel="noreferrer">` — never put a raw user URL in an `href`.
