-- ============================================================
-- Gradenture — users.evaluation (optional starting test after onboarding)
-- ============================================================
-- NULL = never taken. Otherwise the result written by POST /users/me/evaluation:
-- field, situation answers, score and the topics missed (not the single answers).
-- Questions live in backend/src/services/evaluation_service.py.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS evaluation jsonb;
