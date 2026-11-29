-- ============================================================
-- Gradenture — role roadmaps (progress only)
-- ============================================================
-- Roadmap content (sections, topics, resources) lives in reviewed files at
-- backend/src/roadmaps/<slug>.json. This table only stores each user's status
-- per topic; no row = not started. Rows for topics later removed from a file
-- are ignored by the API.
CREATE TABLE IF NOT EXISTS public.roadmap_progress (
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  roadmap    text NOT NULL CHECK (char_length(roadmap) BETWEEN 1 AND 60),
  node_id    text NOT NULL CHECK (char_length(node_id) BETWEEN 1 AND 60),
  status     text NOT NULL CHECK (status IN ('doing', 'done')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, roadmap, node_id)
);

ALTER TABLE public.roadmap_progress ENABLE ROW LEVEL SECURITY;

-- Read-only for clients, own rows only; the API (service role) is the only writer.
CREATE POLICY "roadmap_progress_own_read" ON public.roadmap_progress
  FOR SELECT USING (auth.uid() = user_id);
