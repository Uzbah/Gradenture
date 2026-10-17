-- ============================================================
-- Gradenture — System design sandbox
-- ============================================================
-- design_problems: admin-curated scenarios (seeded by the next migration).
-- Like question_bank: no submitter, no moderation lifecycle, public read.
-- Experience level is derived from difficulty in the API (sandbox_service.EXPERIENCE),
-- so it is not stored here.
CREATE TABLE IF NOT EXISTS public.design_problems (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug           text NOT NULL UNIQUE,
  title          text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 120),
  difficulty     text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard', 'expert')),
  scenario       text NOT NULL CHECK (char_length(scenario) >= 50),
  functional     text[] NOT NULL CHECK (cardinality(functional) > 0),
  non_functional text[] NOT NULL CHECK (cardinality(non_functional) > 0),
  constraints    text[] NOT NULL DEFAULT '{}',
  hints          text[] NOT NULL DEFAULT '{}',
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS design_problems_difficulty_idx ON public.design_problems (difficulty);

ALTER TABLE public.design_problems ENABLE ROW LEVEL SECURITY;

CREATE POLICY "design_problems_public_read" ON public.design_problems
  FOR SELECT USING (true);

-- design_attempts: one private drawing per user per problem (Excalidraw scene
-- JSON). Never public, so no moderation; the API upserts on (user_id, problem_id).
CREATE TABLE IF NOT EXISTS public.design_attempts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  problem_id uuid NOT NULL REFERENCES public.design_problems(id) ON DELETE CASCADE,
  scene      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT design_attempts_one_per_problem UNIQUE (user_id, problem_id)
);

CREATE INDEX IF NOT EXISTS design_attempts_user_updated_idx
  ON public.design_attempts (user_id, updated_at DESC);

CREATE TRIGGER design_attempts_updated_at
  BEFORE UPDATE ON public.design_attempts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE public.design_attempts ENABLE ROW LEVEL SECURITY;

-- Read-only for clients, own rows only; the API (service role) is the only writer.
CREATE POLICY "design_attempts_own_read" ON public.design_attempts
  FOR SELECT USING (auth.uid() = user_id);
