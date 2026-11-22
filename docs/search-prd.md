# PRD: Question Search & Duplicate Detection

| | |
|---|---|
| **Status** | Built (branch `feat/question-search`) |
| **Owner** | Uzbah Naseem |
| **Last updated** | 2026-11-21 |
| **Replaces** | Original PRD §5.2.3 "Keyword search on questions" |
| **How it's built** | Migrations `20261121000001_question_search.sql` + `20261121000002_search_relevance.sql`; `backend/src/services/search_service.py`; see the folder `CLAUDE.md` files. Measured thresholds: Appendix A. |

## 1. Problem

Gradenture's value is its interview questions: curated ones in `question_bank` and community-submitted ones in `interview_questions`. Today the only way to find a question is to filter by domain, company, difficulty or type, then scroll.

- **Students can't look up what they're worried about.** A student who has an interview tomorrow and wonders "will they ask me about conflict with a teammate?" has no way to find out.
- **Phrasing varies.** The same question is written many ways ("tell me about yourself", "introduce yourself", "walk me through your CV"). Students type both short keywords ("sql joins") and whole sentences, and some mix in Roman Urdu. Matching on keywords alone misses most of these.
- **Admins approve duplicates.** Moderators judge each submission alone. Nothing tells them the same question is already in the bank or was approved last week, so duplicates pile up and dilute the content.

## 2. Users

| User | Need |
|------|------|
| **Student** (main user; Pakistan/South Asia, preparing for internships and first jobs) | Find questions about a topic or scenario in their own words, across every source, in one place. |
| **Admin / moderator** | See whether a pending question already exists before approving it. |

## 3. Goals and non-goals

**Goals**
- **G1 — Search by meaning:** one search box returns relevant questions from both sources, even when the wording differs.
- **G2 — Fast:** search feels instant.
- **G3 — Duplicate check:** admins can see likely duplicates of a pending question in one click.
- **G4 — Safe:** search never weakens moderation. Unapproved content is never visible.

**Non-goals (this release)**
- Searching reviews, companies or sandbox problems.
- Filters, sorting or pagination on the results page.
- Showing duplicates to submitters, or blocking a submission automatically.
- Autocomplete or suggestions as you type.
- Public, logged-out search or SEO pages.

## 4. User stories

1. **Short keywords.** As a student, I type "react hooks" and see questions about React hooks, best match first.
2. **Whole sentences.** As a student, I type "how do I answer when they ask about a disagreement with my manager" and see behavioural conflict questions, even though none use those exact words.
3. **One list.** As a student, I see curated and community questions together, each labelled with where it came from.
4. **Clear empty state.** As a student, when nothing matches I'm told so clearly, not shown random questions.
5. **Duplicates in the queue.** As an admin reviewing a pending question, I click "Check for duplicates" and see similar approved or pending questions with a similarity score, so I can reject or request an edit with confidence.

## 5. Requirements

### Functional

| ID | Requirement | Priority |
|----|-------------|----------|
| F1 | A search bar at the top of every signed-in page. Submitting it opens a results page (`/search?q=…`) with the query in the URL. | Must |
| F2 | Results draw on approved `interview_questions` and all of `question_bank`, in one list ranked by relevance. | Must |
| F3 | Ranking combines keyword match and meaning match. A strong match on either one alone is enough to rank high. | Must |
| F4 | Each result shows: its source (Community / Question bank), domain, company, difficulty, type and question text. | Must |
| F5 | Pending, rejected and needs_edit questions never appear in results. | Must |
| F6 | Queries are 2–200 characters after trimming. Anything outside that gets a clear validation message. | Must |
| F7 | When nothing clears the relevance floor, the page shows "No questions match …" instead of weak results. | Must |
| F8 | Each pending question in the admin queue has a "Check for duplicates" action. It lists up to 5 approved or pending questions above the duplicate threshold, with a similarity %. | Must |
| F9 | If a pending question hasn't been indexed yet, the duplicate check says so rather than reporting "no matches". | Must |
| F10 | A new or edited question becomes searchable as soon as it is approved, with no manual step. | Must |
| F11 | Questions imported through `ingest_questions.py` are indexed as part of the import. | Should |
| F12 | Queries with no results are logged, so the relevance settings can be tuned. | Should |

### Non-functional

| ID | Requirement |
|----|-------------|
| N1 | **Latency:** p95 search response under 800 ms at today's volume (≤ 5k questions). |
| N2 | **Resilience:** if the embedding provider (Gemini) is down or rate-limited, search falls back to keyword-only, and submitting still works. Neither returns an error to the user. |
| N3 | **Abuse and cost:** search needs a signed-in user and is limited to 30 searches per minute per user. Each search makes one Gemini embedding call. |
| N4 | **Privacy:** results expose only the public question columns. No submitter identity, admin notes or internal search data (vectors) appear in any API response. |
| N5 | **Infrastructure:** no new services or dependencies. Everything runs in the existing Supabase Postgres (`pgvector`) and the existing `google-genai` package. |
| N6 | **Languages:** English works fully. Roman Urdu or mixed queries should still return sensible results through meaning match, but this is not guaranteed in v1 (see open questions). |

## 6. User experience

- **Search bar:** a single text field with a search icon at the top of the content area, on desktop and mobile. On the results page it stays filled with the current query.
- **Results page:** the title "Search", then question cards in the same style as the Questions page.
- **Page states:**
  - Loading: a spinner.
  - Empty: "No questions match "…"".
  - Error: the error message.
  - No query: a short prompt to type a topic or a question.
- **Admin queue:** a small secondary button on each pending question card. Matches appear inline below it, each with a similarity %, its source, its status and its text.

## 7. Success metrics

Today there is no product analytics, so v1 is measured from server logs. If these numbers matter beyond launch, add proper event tracking.

| Metric | Target (first 4 weeks) | Source |
|--------|------------------------|--------|
| Share of searches with zero results | < 15% | zero-result log (F12) vs. request count |
| Paraphrase recall in the smoke test (`semantic_hit`) | Passes | `backend/smoke_search.py` |
| Duplicates approved after launch | Down vs. the pre-launch baseline (judged by admins) | Admin review of the queue |
| p95 latency | < 800 ms | Server logs |
| Searches failing because of the embedding provider | 0 (keyword fallback) | Server logs |

## 8. Release plan

1. **Ship behind no flag.** The feature is additive, and the existing filters are untouched.
2. **Deploy order:** migration → backend → backfill embeddings for the current 101 questions (about 1 minute, throttled for the free tier) → frontend.
3. **First two weeks:** check the zero-result log weekly and adjust the relevance floor (0.67) and the duplicate threshold (0.95) if needed. Both values were measured with the prototype on 2026-11-21 (see Appendix A).
4. **Before launch:** decide on Gemini billing. The free tier allows 100 embeddings per minute for the whole app.
4. **Rollback:** hide the search bar in the frontend. The new columns and SQL functions are harmless if unused.

## 9. Risks

| Risk | Mitigation |
|------|------------|
| Gemini's embedding model is renamed or shut down (it already happened once, with `gemini-2.0-flash`) | The model is set by env var (`GEMINI_EMBED_MODEL`), and the re-embed script runs with `--all`. |
| The thresholds are wrong for this content | Both are SQL defaults that can be tuned in one small migration, guided by the zero-result logs. |
| **Free-tier quota: 100 embeddings per minute across the whole app** (found in the prototype). Past that, searches lose meaning match. | An in-process query cache; the backfill throttled to 90 per minute; enable Gemini billing before launch if traffic is expected. Keyword fallback means searches degrade, they don't fail. |
| Keyword search misses multi-word queries, because AND semantics require every term (found in the prototype: "sql joins" → 0) | The keyword side ORs the terms and ranks rows that match more terms higher. |
| The bank is 96% technical, so behavioural queries ("tell me about yourself") have nothing to match | This is a content gap, not a search bug. Add behavioural questions to the bank, and use the zero-result log to see which ones students look for. |
| Vectors leak through an existing `select("*")` | The admin queue and flags endpoints switch to explicit column lists, and the smoke test checks that no vector columns leak. |

## 10. Open questions

1. **Roman Urdu:** in the prototype, "mujhe apne baare mein batao" ("tell me about yourself") scored 0.64 against the closest question, just under the 0.67 floor. Since no matching question exists, that's the right outcome for now, but it's only one data point. Test with 10 real student queries once the bank has behavioural questions, before announcing support.
2. **Duplicates at submission:** should the duplicate check run automatically, and later be shown to submitters ("similar questions already exist")? It's out of scope now. Revisit after admins have used the queue panel.
3. **Public search:** should search work for logged-out visitors (SEO, landing page)? That would need IP-based rate limits and a decision on cost.
4. **Opening a result:** there is no question detail page, so a result can't be opened or shared. Is a card enough, or do results need a destination?

## Appendix A — Measured thresholds

Measured on 2026-11-21 against the live 101-question dev bank with `gemini-embedding-001` at 768 dims (a throwaway prototype, then the code review of the first build). These numbers are why the SQL looks the way it does; re-measure them when the bank grows or the embedding model changes.

| Setting | Value | Evidence |
|---------|-------|----------|
| Vector similarity floor | 0.67 | Real matches scored 0.68–0.80 ("sql joins" → the joins question 0.72; "how to test an api" → "How do you test GET, POST…" 0.73). Noise scored 0.57–0.65 ("asdfgh qwerty" 0.63). At the first guess of 0.55, all 20 results cleared the floor for every query. |
| Duplicate threshold | 0.95 | True duplicates scored 0.970–0.987 ("Explain the working of RAG" / "Explain RAG and its working"; "WHERE vs HAVING" / "Difference between Having and Where"). Distinct-but-related questions reached 0.92–0.93 (manual vs automation testing, STLC vs SDLC). At 0.85, 48 of 100 questions had a "duplicate". |
| Keyword terms | ORed, then terms in > 8% of questions (min 5) dropped | AND matched almost nothing ("sql joins" → 0; questions average 39 characters). Plain OR let a single common word match: "explain asdfgh" returned 10 questions. The dropped words were "test" (21 of 101), "explain" and "differ" (10 each); topical words occur in ≤ 5. |
| Rank fusion | RRF, k = 10 | With k = 60, a #1 hit in one list (1/61) ranked below a #30 hit in both (2/90), against F3. With k = 10, a #1 single-list hit beats anything below #12 in both. |
| Embedding quota | 100 texts/min per project (free tier) | Embedding 101 questions in one batch used up the minute and every search after it got a 429. The backfill throttles to 90/min and query vectors are cached. |
| Latency | ~20 ms in Postgres | The SQL runs in ~20 ms. From a dev laptop in Pakistan, a warm search took p50 ≈ 1.1 s and p95 ≈ 1.2 s: Gemini ≈ 0.4 s plus the API→Supabase round trip ≈ 0.4–0.8 s. Whether N1 (p95 < 800 ms) is met depends on hosting the backend near the Supabase region; enforce it there with `SEARCH_P95_MS=800 python smoke_search.py`. |
| Content | 96 of 101 bank questions are technical | Behavioural queries ("tell me about yourself") have no real match yet. That's a content gap, not a search bug. |
