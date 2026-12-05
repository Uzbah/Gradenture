-- ============================================================
-- Gradenture — users.tour_seen_at (one-time welcome tour)
-- ============================================================
-- NULL = the welcome tour still shows after onboarding; set by
-- POST /users/me/tour-seen when the user finishes or skips it.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS tour_seen_at timestamptz;

-- People who already use the app don't need a tour of it.
UPDATE public.users SET tour_seen_at = now()
WHERE onboarding_complete AND tour_seen_at IS NULL;
