"""Hybrid search + admin duplicate check smoke test — python smoke_search.py

Needs the dev server running (python main.py), a super_admin in the database,
GEMINI_API_KEY set, and the 20261121000001_question_search migration applied
with embeddings backfilled (scripts/embed_questions.py --commit).

Submits 3 questions as the super_admin, deletes exactly those rows (and the
flag it raises) at the end. Submitting is limited to 5/hour per user, so a
second run within the hour fails on submit: restart the server to reset it.
"""
import os
import time

import jwt
import requests
from dotenv import load_dotenv

load_dotenv()
# 127.0.0.1, not localhost: on Windows "localhost" tries IPv6 ::1 first and
# uvicorn listens on IPv4 only, adding ~2 s per request (it skewed the latency check).
API = f"http://127.0.0.1:{os.getenv('PORT', '3001')}/api/v1"
SUPA, SRK = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
rest = {"apikey": SRK, "Authorization": f"Bearer {SRK}", "Content-Type": "application/json"}
fails: list[str] = []


def check(label, cond, extra=""):
    print(f"{'PASS' if cond else 'FAIL'}  {label} {extra}")
    if not cond:
        fails.append(label)


def one(path):
    rows = requests.get(f"{SUPA}/rest/v1/{path}", headers=rest).json()
    if not rows:
        raise SystemExit(f"nothing at {path}")
    return rows[0]


timings: list[float] = []


def search(q):
    t = time.perf_counter()
    r = requests.get(f"{API}/search/", headers=A, params={"q": q})
    timings.append(time.perf_counter() - t)
    return r.status_code, (r.json().get("data", []) if r.ok else [])


def search_without_vectors(q):
    """The SQL as it runs when Gemini is down: keyword side only."""
    r = requests.post(f"{SUPA}/rest/v1/rpc/search_questions", headers=rest,
                      json={"q": q, "q_embedding": None, "match_count": 50})
    return r.json() if r.ok else r.text


admin = one("users?select=id&role=eq.super_admin&limit=1")
A = {"Authorization": "Bearer " + jwt.encode(
    {"sub": admin["id"], "aud": "authenticated", "exp": int(time.time()) + 600},
    os.environ["SUPABASE_JWT_SECRET"], algorithm="HS256")}
domain = one("domains?select=id&limit=1")["id"]
company = one("companies?select=id&status=eq.approved&limit=1")["id"]

ORIGINAL = "Tell me about a time you had a conflict with a teammate and how you resolved it."
PENDING = "Explain the difference between optimistic and pessimistic locking in databases."
DUPLICATE = "Describe a time you had a conflict with a team member and how you resolved it."
created: list[str] = []


def submit(text):
    r = requests.post(f"{API}/questions/", headers=A, json={
        "domain_id": domain, "company_id": company, "role_title": "Smoke Tester",
        "question_text": text, "question_type": "behavioural", "difficulty": "easy",
        "asked_date": "2026-11-01"})
    if r.status_code != 201:
        raise SystemExit(f"submit failed ({r.status_code}): {r.text[:200]} — rate limit? restart the server")
    created.append(r.json()["id"])
    return created[-1]


def embedding_of(qid):
    return one(f"interview_questions?id=eq.{qid}&select=embedding")["embedding"]


try:
    original = submit(ORIGINAL)
    requests.patch(f"{API}/admin/questions/{original}", headers=A, json={"status": "approved"})
    pending = submit(PENDING)
    duplicate = submit(DUPLICATE)

    # --- search -------------------------------------------------------------
    _, hits = search("how did you handle a disagreement with a coworker")
    check("semantic_hit: paraphrase with no shared keywords finds it",
          original in [h["id"] for h in hits], f"({len(hits)} hits)")

    _, hits = search("conflict teammate")
    check("keyword_hit: in the top 5", original in [h["id"] for h in hits[:5]])

    _, hits = search(PENDING)
    check("pending_not_searchable", pending not in [h["id"] for h in hits])

    codes = [search(q)[0] for q in ("tell me about yourself", "c++", "???", '"quoted phrase" -minus or')]
    check("search_odd_queries: all 200", codes == [200] * 4, str(codes))

    status, hits = search("asdfgh qwerty")
    check("noise_is_empty", status == 200 and hits == [], f"({len(hits)} hits)")

    # A common word must not drag in matches on its own ("explain" is in ~10% of questions).
    _, hits = search("explain asdfgh")
    check("weak_query_is_empty", hits == [], f"({len(hits)} hits)")
    rows = search_without_vectors("difference between zxcv")
    check("weak_query_empty_without_vectors", rows == [], f"({len(rows)} rows)")
    rows = search_without_vectors("sql joins")
    check("keyword_fallback_still_finds_topics",
          isinstance(rows, list) and any("INNER, LEFT, RIGHT" in r["question_text"] for r in rows))

    _, hits = search("sql joins")
    check("short_keywords_or: joins question in the top 3",
          any("INNER, LEFT, RIGHT" in h["question_text"] for h in hits[:3]))

    # --- duplicates -----------------------------------------------------------
    r = requests.get(f"{API}/admin/questions/{duplicate}/similar", headers=A).json()
    match = next((m for m in r.get("data", []) if m["id"] == original), None)
    check("duplicate_found: indexed and >= 0.95", r.get("indexed") is True and match is not None,
          f"(similarity {match and round(match['similarity'], 3)})")

    # --- nothing vector-shaped leaves the API --------------------------------
    requests.post(f"{API}/questions/{original}/flag", headers=A, json={"reason": "smoke test flag"})
    queue = requests.get(f"{API}/admin/queue", headers=A).json()["data"]["questions"]
    flags = [f["content"] for f in requests.get(f"{API}/admin/flags", headers=A).json()["data"] if f["content"]]
    _, results = search("conflict teammate")
    rows = queue + flags + results
    check("no_vector_columns_leak", rows and not any({"embedding", "search"} & set(x) for x in rows),
          f"({len(rows)} rows checked)")

    # --- resubmit re-embeds only when the text changes -----------------------
    before = embedding_of(duplicate)
    requests.patch(f"{API}/admin/questions/{duplicate}", headers=A,
                   json={"status": "needs_edit", "admin_note": "smoke: reword it"})
    requests.patch(f"{API}/questions/{duplicate}", headers=A,
                   json={"question_text": "Describe a disagreement with a colleague and how you settled it."})
    after_text = embedding_of(duplicate)
    requests.patch(f"{API}/admin/questions/{duplicate}", headers=A,
                   json={"status": "needs_edit", "admin_note": "smoke: notes only"})
    requests.patch(f"{API}/questions/{duplicate}", headers=A, json={"notes": "only the notes changed"})
    check("resubmit_reembeds", before and after_text and after_text != before
          and embedding_of(duplicate) == after_text)

    # PRD N1: p95 < 800 ms. Reported, not asserted: the SQL runs in ~20 ms, the rest
    # is Gemini (~0.4 s) plus the API→Supabase round trip, which depends on where the
    # backend runs (from a dev laptop far from the DB region it alone is 0.4–0.8 s).
    # Set SEARCH_P95_MS (e.g. 800) to enforce it where the backend is deployed.
    # Warm requests only: the first search after a start pays for the Gemini client.
    warm = sorted(timings[1:])
    p50, p95 = warm[len(warm) // 2] * 1000, warm[max(0, round(0.95 * len(warm)) - 1)] * 1000
    budget = int(os.getenv("SEARCH_P95_MS", "0"))
    msg = f"(p50 {p50:.0f} ms, p95 {p95:.0f} ms over {len(warm)} warm searches; PRD target p95 < 800 ms)"
    if budget:
        check(f"latency_p95_under_{budget}ms", p95 < budget, msg)
    else:
        print(f"INFO  latency {msg}")
finally:
    for qid in created:
        requests.delete(f"{SUPA}/rest/v1/content_flags?content_id=eq.{qid}", headers=rest)
        requests.delete(f"{SUPA}/rest/v1/interview_questions?id=eq.{qid}", headers=rest)

print("\n" + ("ALL PASSED" if not fails else f"{len(fails)} FAILED: {fails}"))
raise SystemExit(1 if fails else 0)
