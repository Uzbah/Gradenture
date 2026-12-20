# backend/src/schemas

> **Keep this file current.** If you add, remove, rename, or materially change any file in this folder, update this CLAUDE.md in the same change. A stale CLAUDE.md is worse than none.

Pydantic v2 request models. Validation only; no I/O. Enum-like fields use `Literal[...]` and must match the Postgres `CHECK` constraints in `supabase/migrations`.

- `common.py` — reusable field types: `UUIDStr` (validated id, kept as `str`), `HttpUrlStr` (http/https only, ≤ 500), `DateStr` (real ISO date), `MonthStr` (`YYYY-MM-01`, real month).
- `auth_schema.py` — Register/Login/ForgotPassword/ResendVerification/ResetPassword (`current_password` optional; the service requires it unless the session came from a recovery link). Emails are trimmed + lowercased in a `before` validator; passwords 8–128 chars.
- `evaluation_schema.py` — `EvaluationSchema`: starting test `answers` (question id → option index, ≤ 20); the service checks them against the question set.
- `user.py` — `OnboardingSchema` (full_name 1–80 after trimming/collapsing spaces, domain UUID, skill_level, goal, university 2–100). Also the Profile update, so every field is required there too.
- `question_schema.py` — `QuestionSchema` (text ≥ 20, notes ≤ 500, role ≤ 100, `asked_date` `MonthStr`, ids `UUIDStr`), `QuestionEditSchema` (resubmit), `FlagSchema` (reason 5–500, shared with reviews).
- `review_schema.py` — `ReviewSchema` (text ≥ 50, `interview_date` `MonthStr`, ids `UUIDStr`), `ReviewEditSchema`.
- `application_schema.py` — `ApplicationSchema`, `ApplicationUpdateSchema` (partial: dump with `exclude_unset`; explicit null clears dates/link/notes and is rejected for name/role/status).
- `company_schema.py` — user proposal, admin create/update, merge, manager grant, manager edit request (deliberately has no `status`), edit decision.
- `sandbox_schema.py` — `Difficulty` (`easy|medium|hard|expert`, matches the CHECK), `SceneSchema` (≤ 5,000 elements, ≤ 1 MB serialised; checked after parsing — `ponytail:` cap body size at the proxy if needed).
- `feedback_schema.py` — `FeedbackSchema` (`kind` `suggestion|bug`, message 10–2000 after `clean_text` + trim, optional `page` path cut to 300 chars, shown as text only), `FeedbackActionSchema` (`open|resolved`).
- `roadmap_schema.py` — `ContributionSchema` (a proposed roadmap topic: `section_id`, optional `after_node`, title 3–80 one line, summary 30–1500, priority `must|good|optional` default good, ≤ 8 subtopics of ≤ 60, optional resource title ≤ 120 + `https://` link only — the content files' rule). Limits mirror the `roadmap_contributions` CHECKs.
- `mock_schema.py` — `StartSchema` (roadmap slug pattern, optional `company_id` `UUIDStr`), `AnswerSchema` (answer through `clean_text` + trim, ≤ 4000 = the CHECK; required unless `skipped`).
- `admin_schema.py` — `ModerateSchema`, `UpdateRoleSchema`, `FlagActionSchema`, `IssueActionSchema` (`open|resolved`).
- `__init__.py` — empty.

`website`, `logo_url`, `job_url` are `HttpUrlStr`: they render as `<a href>`, so `javascript:` must never get in.
