-- ============================================================
-- Gradenture — hybrid question search (keyword + pgvector) and
-- the admin duplicate check. See docs/search-prd.md.
-- ============================================================
-- Thresholds were measured on the live question bank with
-- gemini-embedding-001 @ 768 dims (docs/search-implementation.md,
-- "Prototype findings"): real matches 0.68–0.80, noise ≤ 0.65;
-- true duplicates ≥ 0.95, distinct-but-related questions up to 0.93.

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- Embeddings are written by the API (embedding_service) and backfilled by
-- backend/scripts/embed_questions.py. NULL = not indexed yet.
ALTER TABLE public.question_bank ADD COLUMN IF NOT EXISTS embedding extensions.vector(768);
ALTER TABLE public.interview_questions
  ADD COLUMN IF NOT EXISTS embedding extensions.vector(768),
  ADD COLUMN IF NOT EXISTS search tsvector
    GENERATED ALWAYS AS (to_tsvector('english', question_text)) STORED;
CREATE INDEX IF NOT EXISTS interview_questions_search_idx
  ON public.interview_questions USING gin (search);
-- ponytail: no vector index; an exact scan over ~5k rows is a few ms. Add HNSW past ~100k rows.

-- Hybrid search: keyword rank + vector rank, fused with Reciprocal Rank Fusion (k = 60).
-- A NULL q_embedding (Gemini down / over quota) degrades to keyword-only.
-- Only approved community questions are searchable (moderation invariant).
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
  kw AS (
    -- OR the terms: questions are short (avg 39 chars), so AND matched almost
    -- nothing ("sql joins" → 0). plainto gives 'sql' & 'join'; swapping & for |
    -- and casting with ::tsquery (not to_tsquery, which would stem the stems
    -- again) keeps the lexemes as-is. All-stopword q → empty tsquery → no hits.
    SELECT d.source, d.id, row_number() OVER (ORDER BY ts_rank_cd(d.search, x.tq) DESC) AS r
    FROM docs d,
         (SELECT replace(plainto_tsquery('english', q)::text, ' & ', ' | ')::tsquery AS tq) x
    WHERE d.search @@ x.tq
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
    SELECT h.source, h.id, sum(1.0 / (60 + h.r))::float8 AS score
    FROM (SELECT * FROM kw UNION ALL SELECT * FROM vec) h
    GROUP BY h.source, h.id
  )
  SELECT d.source, d.id, d.domain_id, d.company_id, d.role_title, d.question_text,
         d.question_type, d.difficulty, d.upvotes, f.score
  FROM fused f JOIN docs d ON d.source = f.source AND d.id = f.id
  ORDER BY f.score DESC
  LIMIT least(greatest(match_count, 1), 50);
$$;

-- Admin duplicate check: nearest approved/pending community questions + bank questions.
CREATE OR REPLACE FUNCTION public.similar_questions(
  qid uuid, match_count int DEFAULT 5, min_similarity float8 DEFAULT 0.95
) RETURNS TABLE (source text, id uuid, status text, question_text text, company_id uuid, similarity float8)
LANGUAGE sql STABLE SET search_path = public, extensions AS $$
  WITH target AS (
    SELECT t.embedding FROM interview_questions t WHERE t.id = qid AND t.embedding IS NOT NULL
  ),
  docs AS (
    SELECT 'community'::text AS source, i.id, i.status, i.question_text, i.company_id, i.embedding
    FROM interview_questions i WHERE i.status IN ('approved', 'pending') AND i.id <> qid
    UNION ALL
    SELECT 'bank', b.id, 'approved', b.question_text, b.company_id, b.embedding FROM question_bank b
  )
  SELECT d.source, d.id, d.status, d.question_text, d.company_id,
         (1 - (d.embedding <=> t.embedding))::float8 AS similarity
  FROM docs d, target t
  WHERE d.embedding IS NOT NULL AND 1 - (d.embedding <=> t.embedding) >= min_similarity
  ORDER BY d.embedding <=> t.embedding
  LIMIT match_count;
$$;

REVOKE ALL ON FUNCTION public.search_questions(text, extensions.vector, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.similar_questions(uuid, int, float8) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_questions(text, extensions.vector, int) TO service_role;
GRANT EXECUTE ON FUNCTION public.similar_questions(uuid, int, float8) TO service_role;
