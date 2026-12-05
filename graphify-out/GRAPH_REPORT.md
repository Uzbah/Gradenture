# Graph Report - Gradenture  (2026-12-05)

## Corpus Check
- 131 files · ~59,746 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 7, .example 2, .csv 1)

## Summary
- 1102 nodes · 2923 edges · 60 communities (49 shown, 11 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 156 edges (avg confidence: 0.91)
- Token cost: 282,152 input · 0 output

## Community Hubs (Navigation)
- Admin Moderation Backend
- Questions & Reviews Services
- Text Sanitizing & Scripts
- Auth & Session Backend
- App Shell & Auth Pages
- Email & Smoke Tests
- Frontend API & Pages
- Shared UI Components
- Frontend API Calls & Admin Tabs
- Offline Validation Checks
- Router Dependencies & Rate Limits
- Frontend Packages
- Docker Compose Stack
- Application Tracker
- App Entry & Error Handlers
- Resume AI & Sandbox Services
- Prep Topic Routes
- Database & RLS Docs
- Profile Page
- Users & Onboarding
- Design Sandbox UI
- Dashboard & Dialog Actions
- TypeScript Config
- Role Roadmap Scoring
- Embeddings & Search Service
- Backend Architecture Docs
- Prep Checklist Logic
- Frontend Design Docs
- Page & Route Docs
- UI Dialog Docs
- Landing Page
- Roadmaps Page
- Search & Embed Tests
- Project Overview Docs
- Moderation & Duplicate Docs
- Roadmap Routes
- Feedback Module
- Search Ranking Design
- Sandbox Routes
- Search Route
- Search Resilience Docs
- Admin Company Management
- Resume Analyzer Docs
- Backend Conventions Docs
- API Client Docs
- Prep & Roadmap Docs
- Deployment Docs
- Validation Types Docs
- Company Manager Access
- Sandbox Docs
- Column Whitelists
- Moderation Invariant
- Kanban Tracker Docs
- Brand Logo
- Vercel Config

## God Nodes (most connected - your core abstractions)
1. `api()` - 73 edges
2. `AppError` - 68 edges
3. `get_current_user()` - 56 edges
4. `Notice()` - 51 edges
5. `maybe_row()` - 36 edges
6. `Tag()` - 32 edges
7. `Field()` - 30 edges
8. `clean_text()` - 28 edges
9. `require_admin()` - 26 edges
10. `react` - 25 edges

## Surprising Connections (you probably didn't know these)
- `search.py Router (/search)` --implements--> `PRD: Question Search & Duplicate Detection`  [INFERRED]
  backend/src/routers/CLAUDE.md → docs/search-prd.md
- `Admin page (feedback inbox, moderation queue, flags, companies, users)` --shares_data_with--> `similar_questions admin duplicate check`  [INFERRED]
  frontend/src/pages/CLAUDE.md → supabase/migrations/CLAUDE.md
- `Service-Role Authorization Invariant` --rationale_for--> `Service-Role Supabase Client`  [INFERRED]
  CLAUDE.md → backend/src/config/CLAUDE.md
- `AI Resume Analyzer` --implements--> `resume_service (Gemini resume analysis)`  [INFERRED]
  README.md → backend/src/services/CLAUDE.md
- `Admin Panel` --conceptually_related_to--> `admin_service (moderation, _audit)`  [INFERRED]
  README.md → backend/src/services/CLAUDE.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Hybrid Question Search Pipeline** — backend_src_routers_claude_search_router, backend_src_services_claude_search_service, backend_src_services_claude_embedding_service, docs_search_prd_hybrid_ranking, docs_search_prd_rrf_fusion, docs_search_prd_pgvector, docs_search_prd_keyword_fallback [INFERRED 0.85]
- **Layered Backend Architecture** — backend_src_claude_layered_request_flow, backend_src_routers_claude_api_v1_routers, backend_src_config_claude_supabase_client, backend_src_dependencies_claude_get_current_user, backend_src_schemas_claude_common_field_types, backend_src_utils_claude_clean_text [EXTRACTED 1.00]
- **Admin Moderation Flow** — claude_admin_approval_invariant, backend_src_routers_claude_admin_router, backend_src_services_claude_admin_service, backend_src_services_claude_similar_questions, backend_src_services_claude_email_service, readme_admin_panel [INFERRED 0.85]
- **Hybrid question search flow (SearchBar -> Search page -> search_questions)** — frontend_src_claude_search_bar, frontend_src_pages_claude_search, supabase_migrations_claude_question_search, supabase_migrations_claude_search_relevance, supabase_migrations_claude_question_bank [INFERRED 0.85]
- **Read-only client / API-as-sole-writer security model** — supabase_migrations_claude_rls_model, supabase_migrations_claude_rls_lockdown, supabase_claude_migration_rules, frontend_claude_api_only_backend [INFERRED 0.85]
- **Dialog components replacing window.prompt/confirm for moderation and forms** — frontend_src_components_claude_formdialog, frontend_src_components_claude_reasondialog, frontend_src_components_claude_confirmdialog, frontend_src_pages_claude_admin [EXTRACTED 1.00]

## Communities (60 total, 11 thin omitted)

### Community 0 - "Admin Moderation Backend"
Cohesion: 0.07
Nodes (63): maybe_row(), require_admin(), require_super_admin(), create_company(), decide_company_edit(), get_queue(), grant_manager(), list_companies() (+55 more)

### Community 1 - "Questions & Reviews Services"
Cohesion: 0.06
Nodes (30): test_dates(), flag_question(), get_question(), list_questions(), resubmit_question(), submit_question(), upvote_question(), flag_review() (+22 more)

### Community 2 - "Text Sanitizing & Scripts"
Cohesion: 0.06
Nodes (23): test_clean_text_keeps_code(), test_urls_must_be_http(), backfill(), main(), missing_counts(), content_hash(), main(), Row (+15 more)

### Community 3 - "Auth & Session Backend"
Cohesion: 0.10
Nodes (29): test_password_change_needs_current_password(), auth_client(), _init(), forgot_password(), login(), logout(), refresh(), register() (+21 more)

### Community 4 - "App Shell & Auth Pages"
Cohesion: 0.12
Nodes (33): ADMIN_ITEM, App(), FEEDBACK_KINDS, FeedbackButton(), submit(), Layout(), NAV_GROUPS, NavItem (+25 more)

### Community 5 - "Email & Smoke Tests"
Cohesion: 0.09
Nodes (21): pick(), token(), pick(), pick(), tok(), one(), embedding_of(), one() (+13 more)

### Community 6 - "Frontend API & Pages"
Cohesion: 0.12
Nodes (28): Application, BankQuestion, Company, CompanyEdit, CompanyManager, Domain, Feedback, Flag (+20 more)

### Community 7 - "Shared UI Components"
Cohesion: 0.15
Nodes (24): Icon(), PATHS, CheckField(), Choice(), Empty(), FormDialog(), humanize(), LABEL (+16 more)

### Community 8 - "Frontend API Calls & Admin Tabs"
Cohesion: 0.09
Nodes (35): api(), send(), ApiError, extractError(), getToken(), refreshSession(), setToken(), AuthProvider() (+27 more)

### Community 9 - "Offline Validation Checks"
Cohesion: 0.08
Nodes (10): _FakeQuery, raises(), test_admins_cannot_discipline_admins(), test_onboarding_full_name(), test_rate_key_ignores_forged_tokens(), test_roadmap_edits(), test_sandbox_scene_limits(), test_similar_questions_service() (+2 more)

### Community 10 - "Router Dependencies & Rate Limits"
Cohesion: 0.20
Nodes (5): _decode_token(), _fetch_jwks_keys(), user_rate_key(), _first_of_month(), _iso_date()

### Community 11 - "Frontend Packages"
Cohesion: 0.09
Nodes (27): dependencies, @excalidraw/excalidraw@^0.18.0, @radix-ui/themes@^3.2.1, react@^18.3.1, react-dom@^18.3.1, react-router-dom@^6.28.0, devDependencies, @types/react@^18.3.12 (+19 more)

### Community 12 - "Docker Compose Stack"
Cohesion: 0.07
Nodes (27): build, condition, container_name, env_file, environment, healthcheck, ports, volumes (+19 more)

### Community 13 - "Application Tracker"
Cohesion: 0.14
Nodes (14): test_application_update_can_clear(), create_application(), delete_application(), get_application(), list_applications(), update_application(), ApplicationSchema, ApplicationUpdateSchema (+6 more)

### Community 14 - "App Entry & Error Handlers"
Cohesion: 0.10
Nodes (7): api_root(), app_error_handler(), catch_unhandled(), http_exception_handler(), SPAStaticFiles, unhandled_exception_handler(), validation_error_handler()

### Community 15 - "Resume AI & Sandbox Services"
Cohesion: 0.11
Nodes (9): AppError, analyze_resume(), analyze(), _build_prompt(), _extract_text(), _get_client(), get_problem(), list_problems() (+1 more)

### Community 16 - "Prep Topic Routes"
Cohesion: 0.15
Nodes (9): get_current_user(), list_managed(), add_topic(), get_prep(), list_bank_questions(), remove_topic(), reset_topics(), toggle_topic() (+1 more)

### Community 17 - "Database & RLS Docs"
Cohesion: 0.12
Nodes (18): Excalidraw fonts from esm.sh CDN, VITE_API_BASE_URL env, Questions page (filter/submit/upvote/flag), Sandbox system design board (Excalidraw, autosave), supabase folder (hosted, migrations only), Super admin bootstrap (manual UPDATE users.role), admin_audit_log + users.suspended_at, Core schema (domains, users, companies, questions, reviews, flags, applications, prep_progress) (+10 more)

### Community 18 - "Profile Page"
Cohesion: 0.14
Nodes (15): MySubmissions, Stat(), fetchAllCompanies(), useLookups(), loadCompanies(), EditForm(), Footer(), Header() (+7 more)

### Community 19 - "Users & Onboarding"
Cohesion: 0.17
Nodes (9): complete_onboarding(), get_domains(), get_me(), get_my_submissions(), OnboardingSchema, complete_onboarding(), get_domains(), get_me() (+1 more)

### Community 20 - "Design Sandbox UI"
Cohesion: 0.14
Nodes (15): DesignProblem, DesignProblemSummary, BLOCKS, Board(), Elements, FILTERS, LIBRARY, List() (+7 more)

### Community 21 - "Dashboard & Dialog Actions"
Cohesion: 0.14
Nodes (16): ConfirmDialog(), Users(), call(), load(), AppForm(), submit(), Applications(), load() (+8 more)

### Community 22 - "TypeScript Config"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+9 more)

### Community 23 - "Role Roadmap Scoring"
Cohesion: 0.22
Nodes (11): test_role_roadmaps(), _get_user_domain(), _get(), get_roadmap(), list_roadmaps(), _load(), _nodes(), _progress() (+3 more)

### Community 24 - "Embeddings & Search Service"
Cohesion: 0.16
Nodes (5): test_embed_formats_and_validates(), test_embed_returns_none_without_key(), embed(), _get_client(), _query_vector()

### Community 25 - "Backend Architecture Docs"
Cohesion: 0.14
Nodes (12): fastapi 0.115.12, PyJWT 2.12.1, slowapi 0.1.9, supabase 2.29.0, maybe_row() Helper, Service-Role Supabase Client, _decode_token (JWT HS256 + JWKS ES256), get_current_user (+4 more)

### Community 26 - "Prep Checklist Logic"
Cohesion: 0.24
Nodes (9): add_topic(), effective_topics(), get_prep(), list_bank_questions(), _overrides(), remove_topic(), reset_topics(), _roadmap() (+1 more)

### Community 27 - "Frontend Design Docs"
Cohesion: 0.21
Nodes (12): Gradenture Frontend (React 18 + Vite + TS), Phase 2 features (radar chart, streak, AI mock interview, mentorship, leaderboard), Radix Themes UI, SPA deep-link fallback (vercel.json / SPAStaticFiles), Google Fonts: Geist, Geist Mono, Manrope, #root mount loading /src/main.tsx, index.html SPA shell, AuthProvider / useAuth() (+4 more)

### Community 28 - "Page & Route Docs"
Cohesion: 0.19
Nodes (14): App.tsx Layout, NAV_GROUPS and route guards, Global SearchBar (/search?q=), Auth pages (Login, Register, ForgotPassword, ResetPassword), Dashboard page (stats, interview prep, roadmap checklist), Landing page (/ logged out), Onboarding page, frontend/src/pages route table, Profile page (submissions, resubmit, password change) (+6 more)

### Community 29 - "UI Dialog Docs"
Cohesion: 0.19
Nodes (13): FeedbackButton (POST /feedback/), index.css layout-only styles, frontend/src/components overview, ConfirmDialog (replaces window.confirm), FormDialog, Icon.tsx inline SVG icon set, Loading wave skeleton, Notice (error/success Callout) (+5 more)

### Community 30 - "Landing Page"
Cohesion: 0.34
Nodes (13): AppPreview(), Chevron(), delay(), Feature(), Landing(), nth(), PrepArt(), QuestionsArt() (+5 more)

### Community 31 - "Roadmaps Page"
Cohesion: 0.21
Nodes (12): Roadmap, RoadmapNode, RoadmapStatus, RoadmapSummary, LoadError(), NodeDetail(), PRIORITY, RoadmapList() (+4 more)

### Community 32 - "Search & Embed Tests"
Cohesion: 0.27
Nodes (10): _patch_questions_service(), restore(), _patch_search_service(), test_resubmit_reembeds_only_when_text_changes(), test_search_caches_query_vectors(), test_search_falls_back_to_keyword(), test_search_length_checked_after_trim(), test_submit_question_stores_embedding() (+2 more)

### Community 33 - "Project Overview Docs"
Cohesion: 0.23
Nodes (12): Gradenture Backend Overview, embed_questions.py (search embeddings backfill), ingest_questions.py (CSV -> question_bank importer), Smoke Scripts & check_validation.py, Dev Supabase Project (bbwoasmiqxuasjokmrpe), Gradenture Monorepo, p95 Latency < 800 ms (N1), PRD: Question Search & Duplicate Detection (+4 more)

### Community 34 - "Moderation & Duplicate Docs"
Cohesion: 0.20
Nodes (11): Email Notifications via Resend, send_deadline_reminders.py (T-7 / T-1 emails), resend 2.29.0, require_admin / require_super_admin / require_company_manager, admin.py Router (/admin), admin_service (moderation, _audit), companies_service, email_service (+3 more)

### Community 35 - "Roadmap Routes"
Cohesion: 0.22
Nodes (4): get_roadmap(), list_roadmaps(), ProgressSchema, set_status()

### Community 36 - "Feedback Module"
Cohesion: 0.24
Nodes (4): test_feedback(), submit_feedback(), FeedbackSchema, submit()

### Community 37 - "Search Ranking Design"
Cohesion: 0.20
Nodes (5): Supabase Migrations Sequence, Hybrid Keyword + Vector Ranking (F3), pgvector in Supabase Postgres, Roman Urdu Query Support (open question), G1 Search by Meaning

### Community 38 - "Sandbox Routes"
Cohesion: 0.24
Nodes (4): get_problem(), list_problems(), save_attempt(), save_attempt()

### Community 40 - "Search Resilience Docs"
Cohesion: 0.29
Nodes (8): search.py Router (/search), embedding_service (embed, never raises), questions_service / reviews_service, search_service (hybrid search + query cache), Behavioural Content Gap, Gemini Free-Tier Embedding Quota (100/min), Keyword-Only Fallback (N2 Resilience), Zero-Result Query Logging (F12)

### Community 41 - "Admin Company Management"
Cohesion: 0.32
Nodes (6): CompaniesAdmin(), load(), merge(), save(), CompanyForm(), MergeDialog()

### Community 42 - "Resume Analyzer Docs"
Cohesion: 0.29
Nodes (7): google-genai 2.31.0, pdfplumber 0.11.4, python-docx 1.1.2, resume.py Router (/resume/analyze), resume_service (Gemini resume analysis), AI Resume Analyzer, Tech Stack (FastAPI, React 18 + Vite, Supabase, Gemini)

### Community 43 - "Backend Conventions Docs"
Cohesion: 0.33
Nodes (4): catch_unhandled Middleware, AppError, FeedbackSchema, feedback_service

### Community 44 - "API Client Docs"
Cohesion: 0.33
Nodes (5): safeUrl() link sanitization, api.ts fetch wrapper (Bearer token, ApiError, 401 logout), Shared TS interfaces (User, Question, Review, Company, Roadmap, Feedback...), Companies and CompanyProfile pages, company_admins + company_edit_requests

### Community 45 - "Prep & Roadmap Docs"
Cohesion: 0.40
Nodes (5): Remaining Backend Work (unbuilt PRD features), Role Roadmap JSON Content (src/roadmaps), prep_service (effective_topics), roadmap_service (weighted readiness score), Interview Prep Roadmaps & Preparedness Score

### Community 46 - "Deployment Docs"
Cohesion: 0.50
Nodes (3): SPAStaticFiles (frontend/dist with index.html fallback), Docker Compose Dev Stack, Production Single-Container Image

### Community 47 - "Validation Types Docs"
Cohesion: 0.50
Nodes (3): pydantic 2.13.3, Common Field Types (UUIDStr, HttpUrlStr, DateStr, MonthStr), QuestionSchema / FlagSchema

### Community 49 - "Sandbox Docs"
Cohesion: 0.67
Nodes (3): System Design Sandbox, SceneSchema / Difficulty, sandbox_service

### Community 53 - "Brand Logo"
Cohesion: 1.00
Nodes (3): Black 'G' Lettermark, Lime Brand Background Color, Gradenture Logo (logo.png)

## Knowledge Gaps
- **42 isolated node(s):** `Dev Supabase Project (bbwoasmiqxuasjokmrpe)`, `Docker Compose Dev Stack`, `Community Intel (Crowd-sourced Questions & Reviews)`, `Opportunity Tracker Kanban`, `Interview Prep Roadmaps & Preparedness Score` (+37 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 297 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `get_current_user()` connect `Prep Topic Routes` to `Admin Moderation Backend`, `Questions & Reviews Services`, `Text Sanitizing & Scripts`, `Auth & Session Backend`, `Feedback Module`, `Roadmap Routes`, `Sandbox Routes`, `Search Route`, `Offline Validation Checks`, `Router Dependencies & Rate Limits`, `Application Tracker`, `Resume AI & Sandbox Services`, `Company Manager Access`, `Users & Onboarding`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Are the 7 inferred relationships involving `AppError` (e.g. with `test_admins_cannot_discipline_admins()` and `test_password_change_needs_current_password()`) actually correct?**
  _`AppError` has 7 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Dev Supabase Project (bbwoasmiqxuasjokmrpe)`, `Docker Compose Dev Stack`, `Community Intel (Crowd-sourced Questions & Reviews)` to the rest of the system?**
  _42 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Admin Moderation Backend` be split into smaller, more focused modules?**
  _Cohesion score 0.07359781121751026 - nodes in this community are weakly interconnected._
- **Why does `AppError` connect `Resume AI & Sandbox Services` to `Search & Embed Tests`, `Admin Moderation Backend`, `Text Sanitizing & Scripts`, `Auth & Session Backend`, `Questions & Reviews Services`, `Sandbox Routes`, `Offline Validation Checks`, `Application Tracker`, `App Entry & Error Handlers`, `Users & Onboarding`, `Role Roadmap Scoring`, `Embeddings & Search Service`, `Prep Checklist Logic`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **Should `Questions & Reviews Services` be split into smaller, more focused modules?**
  _Cohesion score 0.059027777777777776 - nodes in this community are weakly interconnected._
- **Why does `require_admin()` connect `Admin Moderation Backend` to `Prep Topic Routes`, `Offline Validation Checks`, `Router Dependencies & Rate Limits`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._