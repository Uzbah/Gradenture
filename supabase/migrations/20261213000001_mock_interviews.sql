-- ============================================================
-- Gradenture — AI mock interviews
-- ============================================================
-- A session = one practice interview for a role roadmap (backend/src/roadmaps/<slug>.json),
-- optionally at one company. Its turns are the questions asked: the main questions
-- (picked from question_bank, or made from roadmap topics when the bank runs short) and at
-- most one AI follow-up per main question. Each answer is graded by Gemini against the
-- roadmap topic it belongs to. The API (service role) is the only writer.
CREATE TABLE IF NOT EXISTS public.mock_sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  roadmap      text NOT NULL CHECK (roadmap ~ '^[a-z0-9-]{1,60}$'),
  company_id   uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  status       text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  score        smallint CHECK (score BETWEEN 0 AND 100),  -- overall %, set on completion
  created_at   timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

-- History list and the weekly free-session count both read by user, newest first.
CREATE INDEX IF NOT EXISTS mock_sessions_user_created_idx ON public.mock_sessions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.mock_turns (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id       uuid NOT NULL REFERENCES public.mock_sessions(id) ON DELETE CASCADE,
  position         smallint NOT NULL CHECK (position BETWEEN 1 AND 20),  -- main question number
  follow_up        boolean NOT NULL DEFAULT false,
  question_bank_id uuid REFERENCES public.question_bank(id) ON DELETE SET NULL,
  question         text NOT NULL CHECK (char_length(question) BETWEEN 5 AND 1000),
  node_id          text CHECK (char_length(node_id) <= 60),  -- roadmap topic it was graded against
  answer           text CHECK (char_length(answer) <= 4000),  -- NULL = not answered yet
  skipped          boolean NOT NULL DEFAULT false,
  score            smallint CHECK (score BETWEEN 0 AND 10),
  feedback         jsonb,  -- {correctness, depth, clarity, went_well, missing[], better_answer}
  answered_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, position, follow_up)
);

ALTER TABLE public.mock_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_turns ENABLE ROW LEVEL SECURITY;

-- Read-only for clients, own rows only.
CREATE POLICY "mock_sessions_own_read" ON public.mock_sessions
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "mock_turns_own_read" ON public.mock_turns
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM public.mock_sessions s WHERE s.id = session_id AND s.user_id = auth.uid()
  ));
