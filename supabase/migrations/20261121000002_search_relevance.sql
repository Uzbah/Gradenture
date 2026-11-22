-- ============================================================
-- Gradenture — search_questions relevance fixes (code review of
-- 20261121000001_question_search.sql). Same signature and output.
-- ============================================================
-- 1. Weak queries now reach the empty state. The OR keyword side matched any
--    single word, so "explain asdfgh" returned 10 questions (more when Gemini
--    is down and keywords are all there is). Query terms that occur in more
--    than 8% of searchable questions (min 5) are dropped — on the 101-row dev
--    bank that removes "test" (21 rows), "explain" and "differ" (10 each) and
--    keeps every topical term (≤ 5 rows). Keyword hits rank by how many kept
--    terms they match, shorter question first. Lexemes are matched with
--    plainto_tsquery('simple', t), so no tsquery text is parsed (quotes,
--    hyphens and symbols are safe).
-- 2. A strong match in one list now ranks high. With RRF k = 60, a #1 hit in
--    one list (1/61) lost to a #30 hit in both (2/90). k = 10 keeps the
--    both-lists boost but a #1 single-list hit beats anything below #12 in both.
-- Vector floor (0.67) and candidate counts (50) are unchanged.

CREATE OR REPLACE FUNCTION public.search_questions(
  q text, q_embedding extensions.vector(768), match_count int DEFAULT 20
) RETURNS TABLE (source text, id uuid, domain_id uuid, company_id uuid, role_title text,
                 question_text text, question_type text, difficulty text, upvotes int, score float8)
LANGUAGE sql STABLE SET search_path = public, extensions AS $$
  WITH docs AS (
    SELECT 'community'::text AS source, i.id, i.domain_id, i.company_id, i.role_title,
           i.question_text, i.question_type, i.difficulty, i.upvotes, i.search, i.embedding
    FROM interview_questions i WHERE i.status = 'approved'
    UNION ALL
    SELECT 'bank', b.id, b.domain_id, b.company_id, b.role_title,
           b.question_text, b.question_type, b.difficulty, NULL::int, b.search, b.embedding
    FROM question_bank b
  ),
  terms AS (
    SELECT plainto_tsquery('simple', t) AS tq,
           (SELECT count(*) FROM docs d WHERE d.search @@ plainto_tsquery('simple', t)) AS df
    FROM unnest(tsvector_to_array(to_tsvector('english', q))) AS t
  ),
  kept AS (
    SELECT tq FROM terms WHERE df <= greatest(5, 0.08 * (SELECT count(*) FROM docs))
  ),
  kw AS (
    SELECT d.source, d.id,
           row_number() OVER (ORDER BY count(*) DESC, length(d.question_text)) AS r
    FROM docs d JOIN kept k ON d.search @@ k.tq
    GROUP BY d.source, d.id, d.question_text
    ORDER BY r LIMIT 50
  ),
  vec AS (
    SELECT d.source, d.id, row_number() OVER (ORDER BY d.embedding <=> q_embedding) AS r
    FROM docs d
    WHERE q_embedding IS NOT NULL AND d.embedding IS NOT NULL
      AND 1 - (d.embedding <=> q_embedding) >= 0.67   -- floor: hits 0.68–0.80, noise ≤ 0.65
    ORDER BY r LIMIT 50
  ),
  fused AS (
    SELECT h.source, h.id, sum(1.0 / (10 + h.r))::float8 AS score
    FROM (SELECT * FROM kw UNION ALL SELECT * FROM vec) h
    GROUP BY h.source, h.id
  )
  SELECT d.source, d.id, d.domain_id, d.company_id, d.role_title, d.question_text,
         d.question_type, d.difficulty, d.upvotes, f.score
  FROM fused f JOIN docs d ON d.source = f.source AND d.id = f.id
  ORDER BY f.score DESC
  LIMIT least(greatest(match_count, 1), 50);
$$;

-- CREATE OR REPLACE keeps existing grants; restated so this file stands alone.
REVOKE ALL ON FUNCTION public.search_questions(text, extensions.vector, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_questions(text, extensions.vector, int) TO service_role;
