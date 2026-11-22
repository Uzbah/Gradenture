-- ============================================================
-- Gradenture — personal roadmap edits
-- ============================================================
-- Default roadmap topics live in backend prep_service.TOPICS (per domain slug).
-- Each user can add their own topics or remove defaults; a user's roadmap =
-- defaults − 'removed' + 'added' (added ones in creation order). Deleting a
-- user's rows here resets their roadmap to the defaults.
CREATE TABLE IF NOT EXISTS public.prep_topic_overrides (
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  domain_id  uuid NOT NULL REFERENCES public.domains(id) ON DELETE CASCADE,
  topic      text NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 80),
  action     text NOT NULL CHECK (action IN ('added', 'removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, domain_id, topic)
);

ALTER TABLE public.prep_topic_overrides ENABLE ROW LEVEL SECURITY;

-- Read-only for clients, own rows only; the API (service role) is the only writer.
CREATE POLICY "prep_topic_overrides_own_read" ON public.prep_topic_overrides
  FOR SELECT USING (auth.uid() = user_id);
