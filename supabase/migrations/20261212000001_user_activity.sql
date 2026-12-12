-- ============================================================
-- Gradenture — daily activity (dashboard streak)
-- ============================================================
-- One row per user per day (Pakistan time) on which they did something in the
-- app: any signed-in write (tick a topic, submit, upvote, track an application,
-- analyse a resume, draw in the sandbox...). The API records it; the streak is
-- computed from these rows.
CREATE TABLE IF NOT EXISTS public.user_activity (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  day     date NOT NULL,
  PRIMARY KEY (user_id, day)
);

ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;

-- Read-only for clients, own rows only; the API (service role) is the only writer.
CREATE POLICY "user_activity_own_read" ON public.user_activity
  FOR SELECT USING (auth.uid() = user_id);
