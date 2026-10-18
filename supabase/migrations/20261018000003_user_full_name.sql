-- ============================================================
-- Gradenture — users.full_name (asked at onboarding, shown in the greeting)
-- ============================================================
-- Nullable: users who onboarded before this have no name until they add one
-- in Profile. Private profile data — public serializers never select it.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS full_name text
  CHECK (char_length(full_name) BETWEEN 1 AND 80);
