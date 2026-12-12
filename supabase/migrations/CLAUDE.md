# supabase/migrations

> **Keep this file current.** If you add, remove, rename, or materially change any file in this folder, update this CLAUDE.md in the same change. A stale CLAUDE.md is worse than none.

Run in order. Filenames are `YYYYMMDDHHMMSS_name.sql`.

| File | Creates |
|------|---------|
| `20260427000001_initial_schema.sql` | `domains` (seeded with 8 rows), `users` (mirrors `auth.users`, holds `role`, onboarding fields), `update_updated_at()` trigger fn. RLS: domains public read; users own-row select/update/insert. |
| `20260427000002_remaining_tables.sql` | `companies`, `interview_questions`, `interview_reviews`, `question_upvotes`, `content_flags`, `applications`, `prep_progress` + triggers. RLS: approved-only public reads; authenticated inserts on questions/reviews/flags; own-row on upvotes/applications/prep. |
| `20260427000003_upvote_functions.sql` | `increment_upvotes(qid)` / `decrement_upvotes(qid)` — `SECURITY DEFINER`, called by the API via RPC. |
| `20260427000004_admin_audit_log.sql` | `admin_audit_log` (RLS on, no policies → service role only); adds `users.suspended_at`. |
| `20260427000005_company_admins.sql` | `company_admins` (per-company managers) and `company_edit_requests` (moderated profile edits). Both RLS on, no policies. |
| `20260427000006_question_bank.sql` | `question_bank` (curated, public read, full-text `search` column) + UI/UX and QA domains. |
| `20261017000001_rls_lockdown.sql` | Drops every client write policy (users role escalation, pre-approved inserts, own-row `FOR ALL`) → clients are read-only; drops `increment_upvotes`/`decrement_upvotes`. |
| `20261017000002_toggle_upvote.sql` | `toggle_upvote(qid, uid)` → jsonb `{upvoted, upvotes}` or NULL; row-locked, recounts; service_role only. Resyncs drifted counters. |
| `20261017000003_integrity_and_indexes.sql` | One open flag per user/item; FKs on flags / edit requests / `reviewed_by` / `granted_by` get `ON DELETE`; `companies.submitted_by`; list indexes. |
| `20261018000001_design_sandbox.sql` | `design_problems` (curated, public read, difficulty `easy|medium|hard|expert`) and `design_attempts` (one Excalidraw scene per user per problem, own-row read, `updated_at` trigger). |
| `20261018000003_user_full_name.sql` | `users.full_name` (nullable, 1–80 chars) — asked at onboarding, used in the dashboard greeting. Private: never in public serializers. |
| `20261122000001_prep_topic_overrides.sql` | `prep_topic_overrides` (user, domain, topic, `added`/`removed`): personal roadmap edits on top of the default topics in `prep_service.TOPICS`. Own-row read, cascades on user/domain delete. |
| `20261129000001_roadmap_progress.sql` | `roadmap_progress` (user, roadmap slug, node id, status `doing`/`done`; no row = not started). Content lives in `backend/src/roadmaps/*.json`, not the DB. Own-row read, cascades on user delete. |
| `20261130000001_feedback.sql` | `feedback` (user, `kind` suggestion/bug, message 10–2000, `page` path, `status` open/resolved) + `(status, created_at)` index. RLS on, no policies → service role only. Cascades on user delete. |
| `20261205000001_platform_issues.sql` | `platform_issues` (one row per distinct backend warning/error: `fingerprint` unique, `level` warning/error, source, message, latest stack trace in `detail`, `count`, first/last seen, `status` open/resolved, `last_alerted_at`). RLS on, no policies → service role only. `record_platform_issue(...)` → jsonb `{id, count, alert}`: atomic upsert, reopens a resolved issue, `alert` when new/reopened/count hits 10, 100, 1000, 10000, at most once an hour per issue; service_role only. |
| `20261206000001_user_tour_seen.sql` | `users.tour_seen_at` (NULL = the welcome tour still shows). Backfills `now()` for users who already finished onboarding, so only new sign-ups see the tour. |
| `20261212000001_user_activity.sql` | `user_activity` (user, `day` date in Pakistan time; PK both): one row per day the user did any signed-in write. Feeds the dashboard streak. Own-row read, cascades on user delete. |
| `20261212000002_roadmap_contributions.sql` | `roadmap_contributions` (user-proposed roadmap topic: roadmap slug, `section_id`, `after_node` (NULL = end of the step), title 3–80, summary 30–1500, priority, ≤ 8 `topics`, optional https resource, `submitted_by` SET NULL, status `pending/approved/rejected`, admin note, reviewer). Approved rows are merged into the JSON content by the API; their topic id is `c-` + 12 hex of `id`. RLS on, no policies → service role only. Also widens `admin_audit_log.target_type` to `feedback`, `issue`, `roadmap_contribution` (feedback/issue audits failed the old CHECK). |
| `20261018000002_design_problems_seed.sql` | 20 problems, 5 per difficulty, idempotent on `slug`. Revise via a new migration that UPDATEs by slug. |
| `20261121000001_question_search.sql` | `pgvector` (schema `extensions`); `embedding vector(768)` on `question_bank` and `interview_questions` (NULL = not indexed); full-text `search` column + GIN on `interview_questions`. `search_questions(q, q_embedding, match_count)`: approved community + bank, keyword terms ORed, vector floor 0.67, fused with RRF, NULL embedding → keyword-only (ranking superseded by `…000002`). `similar_questions(qid, match_count, min_similarity 0.95)`: admin duplicate check against approved/pending + bank. Both service_role only. Thresholds: `docs/search-prd.md` Appendix A. |
| `20261121000002_search_relevance.sql` | Replaces `search_questions` (same signature): keyword side drops query terms found in > 8% of searchable questions (min 5) and ranks by kept terms matched — so "explain asdfgh" reaches the empty state; RRF k = 10 so a strong single-list hit ranks high. |

Status enums live in `CHECK` constraints: submission `pending|approved|rejected|needs_edit`; company `pending|approved`; role `user|admin|super_admin`; application `applied|interview|offer|rejected|closed`; roadmap progress `doing|done`; roadmap contribution `pending|approved|rejected`; feedback kind `suggestion|bug`, status `open|resolved`; platform issue level `warning|error`, status `open|resolved`.

RLS model: the API (service role) is the only writer. Client policies are SELECT-only (public approved rows, own rows), because the anon key is public by design. If a browser client ever needs to write, add a narrow policy with a `WITH CHECK` in a new migration — never `FOR ALL`, never on `users.role`. New functions must `REVOKE ... FROM PUBLIC, anon, authenticated` (Supabase grants them by default).
