-- ============================================================
-- Gradenture — community contributions to role roadmaps
-- ============================================================
-- A signed-in user proposes a topic for a roadmap step; an admin approves or
-- rejects it in the moderation queue. Approved rows are merged into the
-- roadmap's JSON content at read time (roadmap_service), placed in their step
-- right after `after_node` (an existing topic id; NULL = end of the step).
-- Their node id is "c-" + the first 12 hex chars of `id`, and that id is what
-- roadmap_progress stores.
CREATE TABLE IF NOT EXISTS public.roadmap_contributions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  roadmap        text NOT NULL CHECK (roadmap ~ '^[a-z0-9-]{1,60}$'),
  section_id     text NOT NULL CHECK (char_length(section_id) BETWEEN 1 AND 60),
  after_node     text CHECK (char_length(after_node) <= 60),
  title          text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 80),
  summary        text NOT NULL CHECK (char_length(summary) BETWEEN 30 AND 1500),
  priority       text NOT NULL DEFAULT 'good' CHECK (priority IN ('must', 'good', 'optional')),
  topics         text[] NOT NULL DEFAULT '{}' CHECK (cardinality(topics) <= 8),
  resource_title text CHECK (char_length(resource_title) <= 120),
  resource_url   text CHECK (resource_url ~ '^https://' AND char_length(resource_url) <= 500),
  submitted_by   uuid REFERENCES public.users(id) ON DELETE SET NULL,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note     text,
  reviewed_by    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS roadmap_contributions_status_idx
  ON public.roadmap_contributions (status, roadmap, created_at);

-- RLS on, no policies: only the API (service role) reads or writes contributions.
ALTER TABLE public.roadmap_contributions ENABLE ROW LEVEL SECURITY;

-- The audit log's target types: add roadmap contributions, plus feedback and
-- issue, which the admin panel already writes (their resolve/reopen audits
-- failed this CHECK until now).
ALTER TABLE public.admin_audit_log DROP CONSTRAINT IF EXISTS admin_audit_log_target_type_check;
ALTER TABLE public.admin_audit_log ADD CONSTRAINT admin_audit_log_target_type_check
  CHECK (target_type IN ('question', 'review', 'company', 'user', 'flag', 'question_bank',
                         'feedback', 'issue', 'roadmap_contribution'));
