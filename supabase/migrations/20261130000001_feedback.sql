-- ============================================================
-- Gradenture — feedback to the developers (suggestions, bug reports)
-- ============================================================
-- Sent from the "Feedback" dialog in the app; read and resolved by admins in
-- the Admin panel. `page` is the in-app path the user was on (for bug repro).
CREATE TABLE IF NOT EXISTS public.feedback (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('suggestion', 'bug')),
  message    text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 2000),
  page       text CHECK (char_length(page) <= 300),
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS feedback_status_created_idx ON public.feedback (status, created_at DESC);

-- RLS on, no policies: only the API (service role) reads or writes feedback.
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
