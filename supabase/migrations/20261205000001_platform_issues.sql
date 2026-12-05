-- ============================================================
-- Gradenture — platform issues log (admin-only)
-- ============================================================
-- Backend warnings and errors (unhandled 500s, Gemini/email/auth failures),
-- grouped by fingerprint so a repeating failure is one row with a count.
-- Written by the API's log handler (services/issues_service.py) through
-- record_platform_issue(); read and resolved in Admin → Issues.
CREATE TABLE IF NOT EXISTS public.platform_issues (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint     text NOT NULL UNIQUE CHECK (char_length(fingerprint) <= 64),
  level           text NOT NULL CHECK (level IN ('warning', 'error')),
  source          text NOT NULL CHECK (char_length(source) <= 200),
  message         text NOT NULL CHECK (char_length(message) <= 2000),
  detail          text CHECK (char_length(detail) <= 8000),  -- latest stack trace
  count           int  NOT NULL DEFAULT 1,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  first_seen      timestamptz NOT NULL DEFAULT now(),
  last_seen       timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  last_alerted_at timestamptz
);

CREATE INDEX IF NOT EXISTS platform_issues_status_seen_idx
  ON public.platform_issues (status, last_seen DESC);

-- RLS on, no policies: only the API (service role) reads or writes issues.
ALTER TABLE public.platform_issues ENABLE ROW LEVEL SECURITY;

-- Insert or bump one issue atomically. A resolved issue that happens again
-- reopens. Returns {id, count, alert}: alert = new, reopened, or count hit
-- 10/100/1000/10000 (a spike), and never more than once an hour per issue.

CREATE OR REPLACE FUNCTION public.record_platform_issue(p_fingerprint text, p_level text, p_source text, p_message text, p_detail text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  prev_status text;
  rec public.platform_issues;
  should_alert boolean;
BEGIN
  SELECT status INTO prev_status FROM platform_issues WHERE fingerprint = p_fingerprint FOR UPDATE;

  INSERT INTO platform_issues AS i (fingerprint, level, source, message, detail)
  VALUES (p_fingerprint, p_level, p_source, p_message, p_detail)
  ON CONFLICT (fingerprint) DO UPDATE SET
    count       = i.count + 1,
    last_seen   = now(),
    message     = EXCLUDED.message,
    detail      = COALESCE(EXCLUDED.detail, i.detail),
    level       = CASE WHEN EXCLUDED.level = 'error' THEN 'error' ELSE i.level END,
    status      = 'open',
    resolved_at = NULL
  RETURNING * INTO rec;

  should_alert := (prev_status IS NULL OR prev_status = 'resolved'
                   OR rec.count IN (10, 100, 1000, 10000))
                  AND (rec.last_alerted_at IS NULL OR rec.last_alerted_at < now() - interval '1 hour');
  IF should_alert THEN
    UPDATE platform_issues SET last_alerted_at = now() WHERE id = rec.id;
  END IF;

  RETURN jsonb_build_object('id', rec.id, 'count', rec.count, 'alert', should_alert);
END;
$$;

REVOKE ALL ON FUNCTION public.record_platform_issue(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_platform_issue(text, text, text, text, text) TO service_role;
