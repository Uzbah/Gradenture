# Hybrid Question Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One global search box that returns approved community questions and curated question-bank questions in a single ranked list, matching by meaning as well as by keyword, plus a "possible duplicates" check on pending questions in the admin queue.

**Architecture:** Everything lives in the existing Supabase Postgres. Both question tables get a `pgvector` embedding column (Gemini embeddings, 768 dims) and a full-text `tsvector` column. One SQL function runs keyword search and vector search over both tables and merges the two rankings with Reciprocal Rank Fusion (RRF). A second SQL function returns the nearest approved/pending questions to a pending one for the admin queue. At ~5k rows an exact vector scan takes milliseconds, so there is no vector index and no separate vector database.

**Tech Stack:** Supabase Postgres + `pgvector`, FastAPI, `google-genai` (already installed), React 18 + Vite + Radix Themes (`@radix-ui/themes`, already installed).

**Spec:** [`search-prd.md`](search-prd.md) has the product requirements. The engineering decisions agreed in chat on 2026-10-17 are summarised under *Decisions* below. The plan was re-checked against the code on 2026-11-21, after the Radix UI revamp, the design sandbox and the question-bank seed landed.

## Decisions (the spec)

- **Scope:** search covers both tables in one result list. `interview_questions` contributes only `status = 'approved'` rows; `question_bank` contributes all rows.
- **Volume:** ≤ 5k questions, so exact scans, no ANN index.
- **Queries:** users type both short keywords and long sentences, and expect same-meaning matches. Hence hybrid: keyword for short exact queries, vectors for paraphrases.
- **Duplicates:** shown in the admin queue only, never to submitters.
- **UI:** a global search bar in the app shell leads to a `/search` results page. The existing per-list filters stay as they are.

## Global Constraints

- **Embedding dimension is `768`.** It appears as `vector(768)` in SQL and `EMBED_DIM = 768` in Python, and the two must always match.
- **Embedding model:** the default is `gemini-embedding-001`, overridable with the `GEMINI_EMBED_MODEL` env var. Check the id against Google's current Gemini embeddings docs before Task 2. Model ids churn, and this repo already hit one shutdown (`gemini-2.0-flash`).
- **Calibration knobs** (measured with the prototype on 2026-11-21, all tunable later):
  - Search similarity floor: `0.67`.
  - Duplicate threshold: `0.95`.
  - RRF constant: `k = 60`.
  - Candidates per ranking list: `50`.
- **Search endpoint:** `GET /api/v1/search/`.
  - Requires a JWT and is rate-limited to `30/minute` per user.
  - `q` must be 2–200 chars after stripping.
  - `limit` is 1–50, default 20.
- **Embedding failures never fail anything.** A failed embedding never fails a submit, a resubmit or a search. Writes store `NULL` and searches fall back to keyword-only.
- **Approval invariant:** pending, rejected and needs_edit questions never appear in `/search`.
- **No full selects:** `embedding` and `search` columns never leave the API, so there is no `select("*")` on `interview_questions` or `question_bank`.
- **Function privileges:** new SQL functions `REVOKE ALL ... FROM PUBLIC, anon, authenticated` and `GRANT EXECUTE ... TO service_role` (`supabase/migrations/CLAUDE.md`).
- **Dependencies:** no new Python or npm packages.
- **Conventions:**
  - Responses are `{"data": ...}`.
  - Errors are `raise AppError(status, {"error": msg})`.
  - Id params are `UUIDStr`.
  - Each folder's CLAUDE.md is updated in the same task that changes the folder.

## Database state (checked 2026-11-21)

- **The dev project is live:** `bbwoasmiqxuasjokmrpe.supabase.co`. Earlier notes calling it deleted were wrong.
- **Data:** it holds **1** `interview_questions` row and **100** `question_bank` rows, so the backfill in Task 3 embeds about 101 rows in 2 throttled chunks (about 1 minute).
- **Migrations are applied by hand.** Paste each new file into the SQL editor. Do not run `supabase db push`, because the CLI history is empty and it would re-run everything (see `supabase/CLAUDE.md`).
- **Newest applied migration:** `20261018000003_user_full_name.sql`. The new migration must sort after it.
- **[live DB] steps** run against this dev project with the backend `.env` (`SUPABASE_*` and `GEMINI_API_KEY` set). Smoke scripts create and then delete their own rows there, like the existing `smoke_*.py`.

## Prototype findings (2026-11-21)

These come from `backend/prototype_search.py`, a read-only playground over the live 101 questions using `gemini-embedding-001` at 768 dims. They changed the plan, and every change below is already applied to the tasks.

1. **Keyword search with AND semantics almost never matches.**
   - What we saw: `websearch_to_tsquery` requires *every* term. `sql joins` found 0, because the question about joins doesn't say "SQL". Questions average 39 characters, so most multi-word queries miss.
   - **Change:** the keyword side ORs the terms and lets `ts_rank_cd` reward rows that match more of them.
2. **The 0.55 floor lets everything through.**
   - Real matches scored 0.68–0.80. For example, `sql joins` matched "Explain INNER, LEFT, RIGHT, and OUTER join" at 0.72, and `how to test an api` matched "How do you test GET, POST…" at 0.73.
   - Noise scored 0.57–0.65 (`asdfgh qwerty` 0.63, `kubernetes pods` 0.59), and 20 of 20 results cleared 0.55 for every query.
   - **Change:** the floor is now `0.67`. Known casualties: a paraphrase that only partly fits (`how do you handle a disagreement with a coworker` → 0.69, kept) and the Roman Urdu `mujhe apne baare mein batao` (top 0.64, dropped; no matching question exists anyway).
3. **The 0.85 duplicate threshold flags half the bank.**
   - 48 of about 100 questions have a neighbour ≥ 0.85, and 22 have one ≥ 0.90.
   - True duplicates scored ≥ 0.95: "Explain the working of RAG" / "Explain RAG and its working" at 0.985, and "WHERE vs HAVING" / "Difference between Having and Where" at 0.970.
   - Distinct questions sat at 0.92–0.93: manual vs automation testing, STLC vs SDLC, test case vs test scenario.
   - **Change:** the threshold is now `0.95`. Bonus: the bank already contains real duplicates for admins to clean up.
4. **The Gemini free tier caps embeddings at 100 *texts* per minute per project, and that cap is shared by the whole app.**
   - Embedding the 101 questions as one batch used up the whole minute, and every search after it got a 429.
   - **Changes:**
     - The backfill throttles to 90 texts per minute.
     - Query embeddings are cached in-process.
     - Before launch, either enable billing on the Gemini key or accept that past ~100 searches a minute, the extra searches fall back to keyword-only.
5. **The query embedding call takes 190 ms–1 s** from here (Pakistan to Google). That plus the RPC fits the 800 ms p95 only some of the time, so measure it in Task 8.
6. **The content is narrow.** 96 of 101 bank questions are technical, and only 5 are behavioural. Queries like `tell me about yourself` or `why should we hire you` have no real match. That's a content gap, not a search bug.

## Review Focus

1. **Gemini down, rate-limited, or `GEMINI_API_KEY` unset.**
   - Expected: search still returns keyword hits, and submit still succeeds with a NULL embedding.
   - Tests: Task 2 `test_embed_returns_none_*` and Task 4 `test_search_falls_back_to_keyword`.
2. **Queries that produce an empty or odd tsquery:** all stopwords (`"tell me about yourself"`), symbols (`"c++"`, `"???"`), quotes, `-`/`or` operators.
   - Expected: a 200 with vector-only results or an empty list, never a 500.
   - Test: Task 8 smoke `search_odd_queries`.
3. **A pending question whose exact text is searched.**
   - Expected: it is absent from `/search` until approved.
   - Test: Task 8 smoke `pending_not_searchable`.
4. **Admin queue, flags and search payloads.**
   - Expected: no `embedding` or `search` key anywhere.
   - Test: Task 8 smoke `no_vector_columns_leak`.
5. **Resubmitting a needs_edit question with changed text.**
   - Expected: the embedding is recomputed. Resubmitting with only notes changed keeps the old one.
   - Test: Task 8 smoke `resubmit_reembeds`.

---

### Task 1: Migration — embedding columns, search functions, no leaking selects

**Files:**
- Create: `supabase/migrations/20261121000001_question_search.sql`. It must sort after `20261018000003_user_full_name.sql`; if anything newer has landed by the time you build this, use today's date.
- Modify: `backend/src/services/admin_service.py:44-69` (`get_queue`), `:225-245` (`list_flags`)
- Modify: `supabase/migrations/CLAUDE.md`, `backend/CLAUDE.md` (setup migration list), `backend/src/services/CLAUDE.md`

**Interfaces:**
- **Produces columns:** `question_bank.embedding vector(768)`, `interview_questions.embedding vector(768)` and `interview_questions.search tsvector`.
- **Produces `public.search_questions(q text, q_embedding extensions.vector(768), match_count int DEFAULT 20)`.** It returns `(source text, id uuid, domain_id uuid, company_id uuid, role_title text, question_text text, question_type text, difficulty text, upvotes int, score float8)`, where `source` is `'community'` or `'bank'`.
- **Produces `public.similar_questions(qid uuid, match_count int DEFAULT 5, min_similarity float8 DEFAULT 0.95)`.** It returns `(source text, id uuid, status text, question_text text, company_id uuid, similarity float8)`.
- **Produces `admin_service.QUESTION_ADMIN_COLUMNS: str`,** the explicit column list for admin reads of `interview_questions`.

- [ ] **Step 1: Write the migration**

```sql
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

ALTER TABLE public.question_bank ADD COLUMN IF NOT EXISTS embedding extensions.vector(768);
ALTER TABLE public.interview_questions
  ADD COLUMN IF NOT EXISTS embedding extensions.vector(768),
  ADD COLUMN IF NOT EXISTS search tsvector
    GENERATED ALWAYS AS (to_tsvector('english', question_text)) STORED;
CREATE INDEX IF NOT EXISTS interview_questions_search_idx
  ON public.interview_questions USING gin (search);
-- ponytail: no vector index; an exact scan over ~5k rows is a few ms. Add HNSW past ~100k rows.

-- Hybrid search: keyword rank + vector rank, fused with RRF (k = 60).
-- A NULL q_embedding (Gemini down) degrades to keyword-only.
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
    SELECT d.source, d.id, row_number() OVER (ORDER BY ts_rank_cd(d.search, tq) DESC) AS r
    -- OR the terms (prototype finding 1): plainto gives 'sql' & 'join', so swap & for |.
    -- An all-stopword q gives '' → empty tsquery → NOTICE, zero keyword hits, no error.
    FROM docs d, to_tsquery('english', replace(plainto_tsquery('english', q)::text, ' & ', ' | ')) tq
    WHERE d.search @@ tq
    ORDER BY r LIMIT 50
  ),
  vec AS (
    SELECT d.source, d.id, row_number() OVER (ORDER BY d.embedding <=> q_embedding) AS r
    FROM docs d
    WHERE q_embedding IS NOT NULL AND d.embedding IS NOT NULL
      AND 1 - (d.embedding <=> q_embedding) >= 0.67   -- floor: hits 0.68–0.80, noise ≤ 0.65 (prototype)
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
  qid uuid, match_count int DEFAULT 5, min_similarity float8 DEFAULT 0.95  -- distinct questions reach 0.93
) RETURNS TABLE (source text, id uuid, status text, question_text text, company_id uuid, similarity float8)
LANGUAGE sql STABLE SET search_path = public, extensions AS $$
  WITH target AS (
    SELECT embedding FROM interview_questions WHERE id = qid AND embedding IS NOT NULL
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
```

- [ ] **Step 2: Replace the `select("*")` on `interview_questions` in `get_queue` and `list_flags`.** Use `QUESTION_ADMIN_COLUMNS`, which lists every column from `20260427000002_remaining_tables.sql:24-41` and nothing more, so `embedding` and `search` stay out. In `list_flags` use it only when `flag["content_type"] == "question"` and keep `"*"` for reviews.

- [ ] **Step 3: Check the change offline.**
  - Run: `cd backend && python check_validation.py`
  - Expected: `ALL PASSED`.

- [ ] **Step 4: [live DB] Paste the migration into the SQL editor, run it, then sanity-check it there.**
  - Run `SELECT * FROM search_questions('react hooks', NULL, 5);`. Expected: 0+ rows and no error.
  - Run `SELECT * FROM search_questions('tell me about yourself', NULL, 5);`. Expected: no error (an all-stopword tsquery only raises a NOTICE).
  - Run `SELECT * FROM similar_questions(gen_random_uuid());`. Expected: 0 rows.

- [ ] **Step 5: Update the CLAUDE.md files.**
  - `supabase/migrations/CLAUDE.md`: add the new file to the table.
  - `backend/CLAUDE.md`: add the migration to the setup list.
  - `backend/src/services/CLAUDE.md`: note the `QUESTION_ADMIN_COLUMNS` whitelist.

- [ ] **Step 6: Commit** — `git commit -m "feat(db): embedding columns and hybrid search functions"`

---

### Task 2: Embedding service

**Files:**
- Create: `backend/src/services/embedding_service.py`
- Test: `backend/check_validation.py` (append)
- Modify: `backend/src/services/CLAUDE.md`, `backend/CLAUDE.md` (optional env keys: `GEMINI_EMBED_MODEL`), `README.md` env section

**Interfaces:**
- **Produces `EMBED_DIM = 768`** and **`DEFAULT_EMBED_MODEL = "gemini-embedding-001"`.**
- **Produces `embed(texts: list[str], task: Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"]) -> list[str] | None`.**
  - On success it returns pgvector literals (`"[0.01,-0.2,...]"`), one per input and in input order.
  - It returns `None` when the key is unset, on any exception, or when the count or dimension is wrong, and logs a warning. It never raises.
  - Callers keep each call to 100 texts or fewer.
- **Produces `_client`,** a module-level cached `genai.Client`, which tests replace.

- [ ] **Step 1: Write the failing tests** (in `check_validation.py`; restore module state in `finally`)

```python
def test_embed_returns_none_without_key():
    from src.services import embedding_service as es
    saved_key, saved_client = os.environ.pop("GEMINI_API_KEY", None), es._client
    es._client = None
    try:
        assert es.embed(["hello world"], "RETRIEVAL_QUERY") is None
    finally:
        es._client = saved_client
        if saved_key: os.environ["GEMINI_API_KEY"] = saved_key

def test_embed_formats_and_validates():
    from types import SimpleNamespace as NS
    from src.services import embedding_service as es
    def fake(values):
        return NS(models=NS(embed_content=lambda **kw: NS(embeddings=[NS(values=v) for v in values])))
    saved = es._client
    try:
        es._client = fake([[0.5] * 768])
        out = es.embed(["a question"], "RETRIEVAL_DOCUMENT")
        assert out and out[0].startswith("[0.5,") and out[0].count(",") == 767
        es._client = fake([[0.5] * 10])          # wrong dimension
        assert es.embed(["a question"], "RETRIEVAL_DOCUMENT") is None
        es._client = NS(models=NS(embed_content=lambda **kw: 1 / 0))   # API error
        assert es.embed(["a question"], "RETRIEVAL_DOCUMENT") is None
    finally:
        es._client = saved
```

- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `cd backend && python check_validation.py`
  - Expected: `FAIL test_embed_*` with `ModuleNotFoundError`.

- [ ] **Step 3: Implement `embed()`.**
  - Build the client lazily as `genai.Client(api_key=..., http_options=types.HttpOptions(timeout=5000))`, a 5 s timeout so a hung API can't stall a search. Don't reuse `resume_service._get_client`, which has no timeout and raises `AppError`.
  - Call `client.models.embed_content(model=os.environ.get("GEMINI_EMBED_MODEL", DEFAULT_EMBED_MODEL), contents=texts, config=types.EmbedContentConfig(task_type=task, output_dimensionality=EMBED_DIM))`.
  - Format each vector as `"[" + ",".join(map(str, values)) + "]"`.
  - No normalisation is needed, because cosine distance is scale-invariant.

- [ ] **Step 4: Run the tests and confirm they pass.**
  - Run: `cd backend && python check_validation.py`
  - Expected: `ALL PASSED`.

- [ ] **Step 5: Update the CLAUDE.md files and the README** (env key and service entry).

- [ ] **Step 6: Commit** — `git commit -m "feat: gemini embedding service"`

---

### Task 3: Embed on write, plus the backfill script

**Files:**
- Modify: `backend/src/services/questions_service.py:63-111` (`submit_question`, `resubmit_question`)
- Create: `backend/scripts/embed_questions.py`
- Modify: `backend/scripts/ingest_questions.py:160-161` (call the backfill after commit)
- Modify: `backend/CLAUDE.md` (scripts layout + setup step), `backend/src/services/CLAUDE.md`

**Interfaces:**
- **Consumes:** `embedding_service.embed` (Task 2) and the `embedding` columns (Task 1).
- **Produces `scripts.embed_questions.backfill(redo_all: bool = False) -> dict[str, int]`,** which returns per-table counts `{"question_bank": n, "interview_questions": m}`.

- [ ] **Step 1: Embed in `submit_question`.**
  - Embed the cleaned `question_text` with `"RETRIEVAL_DOCUMENT"` and insert `"embedding": vec[0] if vec else None`.
  - Pending rows are embedded too, because the duplicate check needs them.

- [ ] **Step 2: Embed in `resubmit_question`.** When `"question_text" in changes`, re-embed and add `"embedding"` to `changes`. Otherwise leave the column alone.

- [ ] **Step 3: Write `embed_questions.py`,** following the docstring and CLI conventions of `ingest_questions.py`:

```
python scripts/embed_questions.py                  # dry run: rows missing embeddings, per table
python scripts/embed_questions.py --commit         # embed them
python scripts/embed_questions.py --commit --all   # re-embed everything (after changing GEMINI_EMBED_MODEL)
```

  - **Paging:** in missing-only mode, re-query `embedding IS NULL` from offset 0 on every page, because updated rows drop out of the set. In `--all` mode, order by `id` and page by offset.
  - **Batching:** embed in chunks of 90, sleep 60 s between chunks, and update row by row. The free tier counts each text against 100 per minute per project (prototype finding 4), so the throttle leaves room for live searches. Add `# ponytail: one UPDATE per row, fine at 5k; batch via RPC if it gets slow`.
  - **Failures:** if `embed` returns `None`, stop and print `"embedding failed (key/rate limit?) — re-run to resume"`. Re-running is safe.

- [ ] **Step 4: Hook up the ingest script.** After its final `_audit`, `ingest_questions.py --commit` calls `backfill()` and prints the counts. Import it with `from scripts.embed_questions import backfill`, since `backend/` is already on `sys.path`.

- [ ] **Step 5: Check offline.**
  - Run: `cd backend && python check_validation.py && python scripts/embed_questions.py --help`
  - Expected: `ALL PASSED`, then the usage text.

- [ ] **Step 6: [live DB] Run the backfill.**
  - Run: `python scripts/embed_questions.py` first. Expected: about `100` missing in `question_bank` and `1` in `interview_questions`.
  - Then run `python scripts/embed_questions.py --commit`, then the dry run again.
  - Expected: the second dry run reports `0` missing in both tables.

- [ ] **Step 7: Update the CLAUDE.md files and commit** — `git commit -m "feat: embed questions on submit + backfill script"`

---

### Task 4: Search service and `/search` route

**Files:**
- Create: `backend/src/services/search_service.py`, `backend/src/routers/search.py`
- Modify: `backend/src/routers/__init__.py` (include `search_router`)
- Test: `backend/check_validation.py` (append)
- Modify: `backend/src/routers/CLAUDE.md`, `backend/src/services/CLAUDE.md`, `backend/CLAUDE.md` (Implemented; drop the "Keyword search" item from Remaining)

**Interfaces:**
- **Consumes:** `embedding_service.embed` (Task 2) and the `search_questions` RPC (Task 1).
- **Produces `search_service.search(q: str, limit: int = 20) -> dict`.** It returns `{"data": list[SearchHit]}`, where each hit has the RPC's columns.
- **Produces `GET /api/v1/search/?q=&limit=`.** It requires a JWT and returns the same body.

- [ ] **Step 1: Write the failing tests**

```python
def test_search_falls_back_to_keyword():
    from types import SimpleNamespace as NS
    from src.services import search_service as ss
    calls = []
    saved = ss.embedding_service.embed, ss.supabase
    ss.embedding_service.embed = lambda texts, task: None
    ss.supabase = NS(rpc=lambda name, params: calls.append((name, params)) or NS(execute=lambda: NS(data=[{"id": "x"}])))
    try:
        assert ss.search("  react hooks  ") == {"data": [{"id": "x"}]}
        assert calls == [("search_questions", {"q": "react hooks", "q_embedding": None, "match_count": 20})]
        assert raises(AppError, ss.search, "  a ").status_code == 400
    finally:
        ss.embedding_service.embed, ss.supabase = saved

def test_search_route_validation():
    from src.dependencies.auth import get_current_user
    assert client.get("/api/v1/search/?q=react").status_code == 401
    app.dependency_overrides[get_current_user] = lambda: {"sub": UID, "role": "user"}
    try:
        assert client.get("/api/v1/search/?q=" + "x" * 201).status_code == 400
        assert client.get("/api/v1/search/?q=react&limit=0").status_code == 400
        assert client.get("/api/v1/search/?q=%20%20").status_code == 400
    finally:
        app.dependency_overrides.clear()
```

- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `cd backend && python check_validation.py`
  - Expected: `FAIL test_search_*`.

- [ ] **Step 3: Implement `search()`.** Import `from src.services import embedding_service` and `from src.config.supabase import supabase`, and call both through those module-level names, because the tests patch them.
  - Strip `q`. If it is shorter than 2 chars, raise `AppError(400, {"error": "Search needs at least 2 characters"})`.
  - Call `embedding_service.embed([q], "RETRIEVAL_QUERY")` and take `vec[0]` or `None`.
  - **Cache query vectors** in a module-level dict `_QUERY_CACHE: dict[str, str]` keyed on `q.lower()`, so repeat queries ("tell me about yourself") cost no quota (prototype finding 4).
    - Store only successful embeddings. A `None` (Gemini down) must be retried on the next search, which is why this is a plain dict and not `lru_cache`.
    - When the dict reaches 1000 entries, clear it (`# ponytail: crude eviction; LRU if hit rate matters`).
  - **Test:** add `test_search_caches_query_vectors`. With a counting fake `embed` that returns `["[0.1]"]`, calling `ss.search("React Hooks")` and then `ss.search("react hooks")` makes exactly 1 `embed` call. With a fake that returns `None`, two searches make 2 calls.
  - Call `supabase.rpc("search_questions", {"q": q, "q_embedding": ..., "match_count": limit})`.
  - When there are 0 rows, log `logger.info("search: no results for %r", q)`. These zero-result logs are what tells you later whether to add `pg_trgm` or tune the floor.

- [ ] **Step 4: Implement the router.**
  - `router = APIRouter(prefix="/search", tags=["Search"])`, then `@router.get("/")` with `@limiter.limit("30/minute", key_func=user_rate_key)`.
  - Parameters: `request: Request` first, then `q: Annotated[str, Query(max_length=200)]`, `limit: Annotated[int, Query(ge=1, le=50)] = 20` and `user: Annotated[dict, Depends(get_current_user)]`.
  - Keep it a plain `def`, because the embedding call blocks.

- [ ] **Step 5: Run the tests and confirm they pass.**
  - Run: `cd backend && python check_validation.py`
  - Expected: `ALL PASSED`.

- [ ] **Step 6: Update the CLAUDE.md files and commit** — `git commit -m "feat: hybrid /search endpoint"`

---

### Task 5: Admin duplicates endpoint

**Files:**
- Modify: `backend/src/services/admin_service.py` (add `similar_questions`), `backend/src/routers/admin.py` (add route)
- Test: `backend/check_validation.py` (append)
- Modify: `backend/src/routers/CLAUDE.md`, `backend/src/services/CLAUDE.md`

**Interfaces:**
- **Consumes:** the `similar_questions` RPC (Task 1).
- **Produces `admin_service.similar_questions(question_id: str) -> dict`.** It returns `{"data": list[Similar], "indexed": bool}`.
  - It raises a 404 when the question doesn't exist.
  - When the row has no embedding yet, it returns `indexed: False` with an empty `data`.
- **Produces `GET /api/v1/admin/questions/{question_id}/similar`** (`require_admin`, `UUIDStr`). It is read-only, so there is no `_audit`.

- [ ] **Step 1: Write the failing test**

```python
def test_similar_route_guards():
    from src.dependencies.auth import require_admin
    assert client.get(f"/api/v1/admin/questions/{UID}/similar").status_code == 401
    app.dependency_overrides[require_admin] = lambda: {"sub": UID, "role": "admin"}
    try:
        assert client.get("/api/v1/admin/questions/not-a-uuid/similar").status_code == 400
    finally:
        app.dependency_overrides.clear()
```

(`require_admin` lives in `src.dependencies.auth`, the same import `routers/admin.py:5` uses.)

- [ ] **Step 2: Run the test and confirm it fails** with a 404 for the unknown route.

- [ ] **Step 3: Implement the service and the route.** Look the row up with `maybe_row(... .select("id, embedding").eq("id", question_id))`, then call `supabase.rpc("similar_questions", {"qid": question_id})`. The embedding is read only to check it is there; it is never returned.

- [ ] **Step 4: Run the test and confirm it passes.**
  - Run: `cd backend && python check_validation.py`
  - Expected: `ALL PASSED`.

- [ ] **Step 5: Update the CLAUDE.md files and commit** — `git commit -m "feat(admin): similar-question check for the queue"`

---

### Task 6: Frontend global search

**Files:**
- Create: `frontend/src/pages/Search.tsx`
- Modify: `frontend/src/App.tsx:73-75` (search form inside `<main className="page">`, above `<Outlet />`) and `App.tsx:89-102` (a `/search` route inside the `Layout` routes)
- Modify: `frontend/src/api.ts` (`SearchHit` type), `frontend/src/index.css` (`.page-search`, layout only, using Radix tokens)
- Modify: `frontend/CLAUDE.md` (Implemented; drop "No keyword search box"), `frontend/src/CLAUDE.md`, `frontend/src/pages/CLAUDE.md`

**Interfaces:**
- **Consumes:** `GET /search/?q=` (Task 4).
- **Produces** `export interface SearchHit { source: "community" | "bank"; id: string; domain_id: string; company_id: string | null; role_title: string; question_text: string; question_type: string; difficulty: string | null; upvotes: number | null; score: number }`.

**UI rules (from `frontend/CLAUDE.md`):** every component is Radix Themes. `index.css` holds layout only. Reuse `components/ui.tsx` (`PageHeader`, `Tag`, `Notice`, `Loading`, `Empty`) and the `search` icon in `components/Icon.tsx`. Don't add new CSS colours; use Radix tokens.

- [ ] **Step 1: Add the search form in `Layout`.**
  - It is a `<form role="search" className="page-search">` wrapping a Radix `TextField.Root` with `type="search"`, `name="q"`, `aria-label="Search questions"`, `placeholder="Search interview questions…"`, `minLength={2}` and `maxLength={200}`, plus a `TextField.Slot` holding `<Icon name="search" />`.
  - On submit it calls `navigate("/search?q=" + encodeURIComponent(q.trim()))`.
  - Prefill it from the URL: read `q` with `useSearchParams()` and use `defaultValue={q}` with `key={q}`, so the box shows the current query on `/search` and resets elsewhere.
  - The bar sits at the top of the content column, so it works the same on desktop (sidebar) and mobile (bottom bar). Don't put it in the sidebar, which is icon-width.

- [ ] **Step 2: Build `Search.tsx`, mirroring the cards in `Questions.tsx:96-104`.**
  - It renders `<PageHeader title="Search" />`, reads `q` from `useSearchParams()`, and fetches `` api<{ data: SearchHit[] }>(`/search/?q=${encodeURIComponent(q)}`) `` whenever `q` changes. Ignore a stale response if `q` changed while it was in flight.
  - Each hit is a `<Card size="2" mb="3">` with a `<Flex gap="2" wrap="wrap" mb="2">` of tags, followed by `<Text as="p">{question_text}</Text>`.
    - Tags, in order: `<Tag>` for the source (`"Community"` / `"Question bank"`), `<Tag>` for `domainName` and `companyName` (from `useLookups()`), then `<Tag value={difficulty} />` and `<Tag value={question_type} />`.
  - States:
    - Loading: `<Loading />`.
    - Error: `<Notice error={err.message} />`.
    - Empty: `<Empty>No questions match “{q}”.</Empty>`
    - No `q`: `<Empty>Type a topic or a full question to search.</Empty>`

- [ ] **Step 3: Verify the build.**
  - Run: `cd frontend && npm run build`
  - Expected: it exits 0 with no TS errors.

- [ ] **Step 4: [live DB] Check it manually.** With `npm run dev` and the backend running:
  - Search `system design` (keyword hits from the 100 bank rows), then a paraphrase of a bank question you can see on the Dashboard.
  - Check that results render, that the box stays filled on `/search`, and that the browser back button returns to the previous page.
  - Check the mobile width (375 px): the bar must not overflow beside the bottom nav.

- [ ] **Step 5: Update the CLAUDE.md files and commit** — `git commit -m "feat(web): global question search"`

---

### Task 7: Frontend duplicates panel in the admin queue

**Files:**
- Modify: `frontend/src/pages/Admin.tsx:144-158` (the pending-question `Card` in `Queue`)
- Modify: `frontend/src/pages/CLAUDE.md` (Admin row)

**Interfaces:**
- **Consumes:** `GET /admin/questions/{id}/similar` (Task 5), which returns `{ data: { source; id; status; question_text; company_id; similarity }[]; indexed: boolean }`.

- [ ] **Step 1: Add a local `Duplicates({ id })` component** in `Admin.tsx` and render it between the notes line (`:155`) and `<Actions kind="questions" id={q.id} />` (`:156`).
  - It shows a Radix `<Button size="1" variant="soft" color="gray" mt="3">Check for duplicates</Button>`. `Button` is already imported.
  - On click it fetches once and renders a list below the button:
    - Each match is a row with `<Tag>{Math.round(similarity * 100)}%</Tag>`, `<Tag>{source === "bank" ? "Question bank" : "Community"}</Tag>`, `<Tag value={status} />` (pending shows amber), then `<Text size="2">{question_text}</Text>`.
    - Otherwise `<Text size="2" color="gray">No close matches.</Text>`, or `Not indexed yet — run scripts/embed_questions.py` when `indexed` is false.
    - Errors use `<Notice error={...} />`.
  - It fetches on click rather than on load, so opening the queue isn't N requests.

- [ ] **Step 2: Verify the build.**
  - Run: `cd frontend && npm run build`
  - Expected: it exits 0.

- [ ] **Step 3: Update `pages/CLAUDE.md` and commit** — `git commit -m "feat(admin): duplicates panel on pending questions"`

---

### Task 8: End-to-end smoke test [live DB]

**Files:**
- Create: `backend/smoke_search.py`, following the `smoke_profile.py` pattern (mint a super_admin JWT, use the REST service-role headers for setup and cleanup, call `check(label, cond)`, exit non-zero on any failure)
- Modify: `backend/CLAUDE.md` (Tests line: five smoke scripts), root `CLAUDE.md` (Status: five smoke scripts)

- [ ] **Step 1: Write the script.** It submits via the API as the admin and approves via `PATCH /admin/questions/{id}` with `{"status": "approved"}`, deletes every row it created at the end, and runs these checks:
  - **`semantic_hit`:** approve `"Tell me about a time you had a conflict with a teammate and how you resolved it."`. Then `/search/?q=how did you handle a disagreement with a coworker`, which shares no keywords, returns its id.
  - **`keyword_hit`:** `/search/?q=conflict teammate` returns it within the top 5.
  - **`pending_not_searchable`:** submit and leave pending `"Explain the difference between optimistic and pessimistic locking in databases."`. Searching its exact text does not return its id.
  - **`search_odd_queries`:** `tell me about yourself`, `c++`, `???`, `"quoted phrase" -minus or` all return 200.
  - **`duplicate_found`:** submit `"Describe a time you had a conflict with a team member and how you resolved it."`. `/admin/questions/{id}/similar` has `indexed: true` and includes the approved question's id with `similarity >= 0.95`.
  - **`noise_is_empty`:** `/search/?q=asdfgh qwerty` returns 0 results. Gibberish scored 0.63 in the prototype, under the 0.67 floor.
  - **`short_keywords_or`:** `/search/?q=sql joins` returns "Explain INNER, LEFT, RIGHT, and OUTER join" in the top 3. This needs the OR keyword side or the vector side.
  - **`no_vector_columns_leak`:** neither `embedding` nor `search` appears in any row of `/admin/queue` questions, `/admin/flags` content (flag the approved question first), or `/search` results.
  - **`resubmit_reembeds`:** set the duplicate to `needs_edit`, then resubmit it with new text. Its `embedding` (read via REST) changed. A second needs_edit → resubmit with only `notes` leaves it unchanged.

- [ ] **Step 2: Run it.**
  - Run: `cd backend && python main.py` in one terminal, then `python smoke_search.py` in another.
  - Submitting is rate-limited to `5/hour` per user and the script submits 3 questions, so a second run within the hour fails on submit. Wait it out, or restart the backend to clear slowapi's in-memory counters.
  - Expected: every line `PASS`, exit 0. If `semantic_hit` or `duplicate_found` fails, calibrate the `0.67` / `0.95` knobs in a new migration (never edit an applied one) and record the chosen values here.

- [ ] **Step 3: Update the CLAUDE.md files and commit** — `git commit -m "test: search smoke script"`

---

## Deliberately skipped

- **`pg_trgm` fuzzy matching:** vectors absorb most typos. Add it if the zero-result logs show typo misses.
- **HNSW vector index:** add it past ~100k rows.
- **Search filters and pagination on `/search`, and searching reviews:** add them when users ask.
- **Query-embedding cache and storing the model name per row:** `--all` re-embeds after a model change.
