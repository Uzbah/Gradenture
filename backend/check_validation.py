"""Offline checks for validation + authz guards — python check_validation.py

No server and no database needed (requests are rejected before any query).
Also collectable by pytest if it is ever installed. The smoke_*.py scripts
cover the DB-backed flows against a live dev server.
"""
import os
import time
from typing import get_args

import jwt
from fastapi.testclient import TestClient
from pydantic import ValidationError
from starlette.requests import Request

from main import app
from src.dependencies.exceptions import AppError
from src.dependencies.rate_limit import user_rate_key
from src.schemas.application_schema import ApplicationSchema, ApplicationUpdateSchema
from src.schemas.company_schema import CompanySchema
from src.schemas.question_schema import QuestionEditSchema, QuestionSchema
from src.schemas.sandbox_schema import Difficulty, SceneSchema
from src.schemas.user import OnboardingSchema
from src.routers.prep import TopicSchema
from src.services.prep_service import effective_topics
from src.services.roadmap_service import ROADMAPS, score, validate_roadmap
from src.routers.roadmaps import ProgressSchema
from src.schemas.feedback_schema import FeedbackSchema
from src.services.admin_service import _require_can_discipline
from src.services.auth_service import reset_password
from src.services.sandbox_service import EXPERIENCE
from src.schemas.auth_schema import ResetPasswordSchema
from src.utils.sanitize import clean_text

client = TestClient(app)
UID = "00000000-0000-4000-8000-000000000000"


def raises(exc, fn, *a, **kw):
    try:
        fn(*a, **kw)
    except exc as e:
        return e
    raise AssertionError(f"{fn.__name__} did not raise {exc.__name__}")


def test_clean_text_keeps_code():
    assert clean_text("What does vector<int> v; do?") == "What does vector<int> v; do?"
    assert clean_text("a < b and c > d") == "a < b and c > d"
    assert clean_text("nul\x00byte\tok\n") == "nulbyte\tok\n"


def test_urls_must_be_http():
    assert CompanySchema(name="X", website=" https://x.example ").website == "https://x.example"
    for bad in ("javascript:alert(1)", "data:text/html,hi", "//x.example", "x.example"):
        raises(ValidationError, CompanySchema, name="X", website=bad)
    raises(ValidationError, ApplicationSchema, company_name="X", role_title="Y", job_url="javascript:x")


def test_dates():
    base = dict(domain_id=UID, company_id=UID, role_title="Dev", question_text="x" * 20,
                question_type="technical", difficulty="easy")
    assert QuestionSchema(**base, asked_date="2026-09-01")
    for bad in ("2026-13-01", "2026-09-15", "2026-9-01", "nope"):
        raises(ValidationError, QuestionSchema, **base, asked_date=bad)
    raises(ValidationError, QuestionSchema, **base, asked_date="2026-09-01", notes="n" * 501)
    raises(ValidationError, QuestionSchema, **{**base, "company_id": "nope"}, asked_date="2026-09-01")
    raises(ValidationError, ApplicationSchema, company_name="X", role_title="Y", deadline="2026-02-30")


def test_application_update_can_clear():
    assert ApplicationUpdateSchema(deadline=None).model_dump(exclude_unset=True) == {"deadline": None}
    assert ApplicationUpdateSchema(status="offer").model_dump(exclude_unset=True) == {"status": "offer"}
    raises(ValidationError, ApplicationUpdateSchema, company_name=None)
    raises(ValidationError, ApplicationUpdateSchema, status=None)


def test_malformed_ids_are_400_not_500():
    assert client.get("/api/v1/questions/not-a-uuid").status_code == 400
    assert client.get("/api/v1/reviews/1;drop").status_code == 400
    assert client.get("/api/v1/companies/abc").status_code == 400
    assert client.get("/api/v1/questions/?company_id=abc").status_code == 400
    assert client.get("/api/v1/prep/questions?domain_id=abc").status_code == 400


def test_admins_cannot_discipline_admins():
    admin, sup = {"role": "admin"}, {"role": "super_admin"}
    assert raises(AppError, _require_can_discipline, admin, {"role": "super_admin"}).status_code == 403
    assert raises(AppError, _require_can_discipline, admin, {"role": "admin"}).status_code == 403
    _require_can_discipline(admin, {"role": "user"})
    _require_can_discipline(sup, {"role": "admin"})


def test_password_change_needs_current_password():
    user = {"sub": UID, "email": "x@example.com", "amr": ["password"]}
    e = raises(AppError, reset_password, user, ResetPasswordSchema(password="new-pass-123"))
    assert e.status_code == 400 and "current_password" in e.body["errors"]
    # the recovery-link path skips that check (it then hits Supabase, so not run here)


def test_rate_key_ignores_forged_tokens():
    def req(token):
        return Request({"type": "http", "headers": [(b"authorization", f"Bearer {token}".encode())],
                        "client": ("203.0.113.9", 1)})
    claims = {"sub": UID, "aud": "authenticated", "exp": int(time.time()) + 60}
    assert user_rate_key(req(jwt.encode(claims, "wrong-secret", algorithm="HS256"))) == "203.0.113.9"
    assert user_rate_key(req("garbage")) == "203.0.113.9"
    secret = os.getenv("SUPABASE_JWT_SECRET")
    if secret:
        assert user_rate_key(req(jwt.encode(claims, secret, algorithm="HS256"))) == UID


def test_onboarding_full_name():
    base = dict(domain_id=UID, skill_level="beginner", goal="internship", university="FAST")
    assert OnboardingSchema(**base, full_name="  Taufeeq   Mustafa ").full_name == "Taufeeq Mustafa"
    raises(ValidationError, OnboardingSchema, **base, full_name="   ")
    raises(ValidationError, OnboardingSchema, **base, full_name="x" * 81)
    raises(ValidationError, OnboardingSchema, **base)  # required


def test_spa_routes_serve_index():
    # Only meaningful when the built frontend is present (prod image / after npm run build).
    if not os.path.exists(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist", "index.html")):
        return
    for path in ("/sandbox", "/companies/abc", "/sandbox/practice"):
        r = client.get(path)
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/html"), path
    assert client.get("/api/v1/nope").json() == {"error": "Not found"}
    assert client.get("/assets/missing-file.js").status_code == 404


def test_roadmap_edits():
    defaults = ["A", "B", "C"]
    ov = [{"topic": "B", "action": "removed", "created_at": "1"},
          {"topic": "Z", "action": "added", "created_at": "3"},
          {"topic": "Y", "action": "added", "created_at": "2"}]
    assert effective_topics(defaults, []) == [("A", False), ("B", False), ("C", False)]
    assert effective_topics(defaults, ov) == [("A", False), ("C", False), ("Y", True), ("Z", True)]
    assert TopicSchema(topic="  System   design \x00 ").topic == "System design"
    raises(ValidationError, TopicSchema, topic="   ")
    raises(ValidationError, TopicSchema, topic="x" * 81)
    for method, path in (("post", "/api/v1/prep/topics"), ("delete", "/api/v1/prep/topics?topic=A"),
                         ("post", "/api/v1/prep/topics/reset")):
        assert getattr(client, method)(path, **({"json": {"topic": "A"}} if method == "post" else {})).status_code == 401


def test_unhandled_errors_keep_cors_headers():
    # A crash inside a route must still reach the browser as a readable 500,
    # not an opaque CORS "Failed to fetch".
    import src.services.users_service as users_service
    original = users_service.get_domains
    users_service.get_domains = lambda: 1 / 0
    try:
        r = client.get("/api/v1/domains", headers={"Origin": "http://localhost:5173"})
    finally:
        users_service.get_domains = original
    assert r.status_code == 500 and r.json() == {"error": "Internal server error"}
    if os.getenv("NODE_ENV") == "development":  # localhost:5173 is only allowed in dev
        assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_sandbox_scene_limits():
    assert SceneSchema(elements=[{"type": "rectangle"}]).elements
    raises(ValidationError, SceneSchema, elements=[{}] * 5001)
    raises(ValidationError, SceneSchema, elements=[{"text": "x" * 1_000_001}])


def test_sandbox_requires_auth():
    pid = UID
    assert client.get("/api/v1/sandbox/problems").status_code == 401
    assert client.get(f"/api/v1/sandbox/problems/{pid}").status_code == 401
    assert client.put(f"/api/v1/sandbox/attempts/{pid}", json={"elements": []}).status_code == 401


def test_sandbox_every_difficulty_has_experience():
    assert set(EXPERIENCE) == set(get_args(Difficulty))


def test_admin_question_columns_exclude_vectors():
    # Admin reads of interview_questions must not ship the embedding / tsvector
    # columns (megabytes of floats per queue load) — select("*") would.
    from src.services import admin_service
    cols = {c.strip() for c in admin_service.QUESTION_ADMIN_COLUMNS.split(",")}
    assert not cols & {"*", "embedding", "search"}
    assert {"id", "question_text", "status", "notes", "submitted_by", "admin_note", "created_at"} <= cols



def test_embed_returns_none_without_key():
    from src.services import embedding_service as es
    saved_key, saved_client = os.environ.pop("GEMINI_API_KEY", None), es._client
    es._client = None
    try:
        assert es.embed(["hello world"], "RETRIEVAL_QUERY") is None
    finally:
        es._client = saved_client
        if saved_key:
            os.environ["GEMINI_API_KEY"] = saved_key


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
        es._client = fake([[0.5] * 768] * 2)     # wrong count
        assert es.embed(["a question"], "RETRIEVAL_DOCUMENT") is None
        es._client = NS(models=NS(embed_content=lambda **kw: 1 / 0))   # API error
        assert es.embed(["a question"], "RETRIEVAL_DOCUMENT") is None
    finally:
        es._client = saved


class _FakeQuery:
    """Records every chained call; execute() returns the canned data."""
    def __init__(self, log, data):
        self.log, self.data = log, data

    def __getattr__(self, name):
        def call(*args, **kwargs):
            self.log.append((name, args))
            return self
        return call

    def execute(self):
        from types import SimpleNamespace
        return SimpleNamespace(data=self.data)


def _patch_questions_service(embed_result, row=None):
    """Swap questions_service's DB, email and embedder for fakes; returns (log, restore)."""
    from types import SimpleNamespace as NS
    from src.services import questions_service as qs
    log = []
    saved = (qs.supabase, qs.maybe_row, qs.email_service, qs.embedding_service.embed)
    qs.supabase = NS(table=lambda name: _FakeQuery(log, [{"id": UID}]))
    qs.maybe_row = lambda query: row
    qs.email_service = NS(send_submission_confirmation=lambda *a: None)
    qs.embedding_service.embed = lambda texts, task: log.append(("embed", texts, task)) or embed_result

    def restore():
        qs.supabase, qs.maybe_row, qs.email_service, qs.embedding_service.embed = saved
    return log, restore


def _written(log, method):
    return next(args[0] for name, *rest in log if name == method for args in rest)


def test_submit_question_stores_embedding():
    from src.services import questions_service as qs
    body = QuestionSchema(domain_id=UID, company_id=UID, role_title="SWE", difficulty="easy",
                          question_text="Explain the difference between TCP and UDP",
                          question_type="technical", asked_date="2026-10-01")
    for embed_result, expected in ((["[0.1]"], "[0.1]"), (None, None)):
        log, restore = _patch_questions_service(embed_result)
        try:
            qs.submit_question({"sub": UID, "email": "x@example.com"}, body)
            assert ("embed", ["Explain the difference between TCP and UDP"], "RETRIEVAL_DOCUMENT") in log
            assert _written(log, "insert")["embedding"] == expected   # failure → NULL, submit still works
        finally:
            restore()


def test_resubmit_reembeds_only_when_text_changes():
    from src.services import questions_service as qs
    row = {"status": "needs_edit", "question_text": "Old question text, long enough"}
    log, restore = _patch_questions_service(["[0.2]"], row)
    try:
        qs.resubmit_question({"sub": UID}, UID, QuestionEditSchema(question_text="New question text, long enough"))
        assert _written(log, "update")["embedding"] == "[0.2]"
    finally:
        restore()
    log, restore = _patch_questions_service(["[0.2]"], row)
    try:
        qs.resubmit_question({"sub": UID}, UID, QuestionEditSchema(notes="only the notes changed"))
        assert "embedding" not in _written(log, "update")
        assert not any(entry[0] == "embed" for entry in log)
    finally:
        restore()


def _patch_search_service(embed_fn, rows):
    from types import SimpleNamespace as NS
    from src.services import search_service as ss
    calls = []
    saved = ss.embedding_service.embed, ss.supabase
    ss._QUERY_CACHE.clear()
    ss.embedding_service.embed = embed_fn
    ss.supabase = NS(rpc=lambda name, params: calls.append((name, params)) or NS(execute=lambda: NS(data=rows)))

    def restore():
        ss.embedding_service.embed, ss.supabase = saved
        ss._QUERY_CACHE.clear()
    return calls, restore


def test_search_falls_back_to_keyword():
    from src.services import search_service as ss
    calls, restore = _patch_search_service(lambda texts, task: None, [{"id": "x"}])
    try:
        assert ss.search("  react hooks  ") == {"data": [{"id": "x"}]}
        assert calls == [("search_questions", {"q": "react hooks", "q_embedding": None, "match_count": 20})]
        assert raises(AppError, ss.search, "  a ").status_code == 400
    finally:
        restore()


def test_search_caches_query_vectors():
    from src.services import search_service as ss
    embeds = []
    calls, restore = _patch_search_service(lambda texts, task: embeds.append(texts) or ["[0.1]"], [])
    try:
        ss.search("React Hooks")
        ss.search("react hooks")
        assert len(embeds) == 1 and calls[1][1]["q_embedding"] == "[0.1]"
    finally:
        restore()
    embeds.clear()
    calls, restore = _patch_search_service(lambda texts, task: embeds.append(texts) or None, [])
    try:
        ss.search("react hooks")
        ss.search("react hooks")
        assert len(embeds) == 2   # a failed embedding is retried, not cached
    finally:
        restore()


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


def test_similar_route_guards():
    from src.dependencies.auth import require_admin
    assert client.get(f"/api/v1/admin/questions/{UID}/similar").status_code == 401
    app.dependency_overrides[require_admin] = lambda: {"sub": UID, "role": "admin"}
    try:
        assert client.get("/api/v1/admin/questions/not-a-uuid/similar").status_code == 400
    finally:
        app.dependency_overrides.clear()


def test_similar_questions_service():
    from types import SimpleNamespace as NS
    from src.services import admin_service as adm
    calls = []
    saved = adm.supabase, adm.maybe_row
    adm.supabase = NS(table=lambda name: _FakeQuery([], None),
                      rpc=lambda name, params: calls.append((name, params)) or NS(execute=lambda: NS(data=[{"id": "d"}])))
    try:
        adm.maybe_row = lambda q: None
        assert raises(AppError, adm.similar_questions, UID).status_code == 404
        adm.maybe_row = lambda q: {"id": UID, "embedding": None}       # not indexed yet: no RPC
        assert adm.similar_questions(UID) == {"data": [], "indexed": False} and not calls
        adm.maybe_row = lambda q: {"id": UID, "embedding": "[0.1]"}
        out = adm.similar_questions(UID)
        assert out == {"data": [{"id": "d"}], "indexed": True}         # vector never returned
        assert calls == [("similar_questions", {"qid": UID})]
    finally:
        adm.supabase, adm.maybe_row = saved


def test_search_length_checked_after_trim():
    from src.dependencies.auth import get_current_user
    from src.services import search_service as ss
    calls, restore = _patch_search_service(lambda texts, task: None, [])
    app.dependency_overrides[get_current_user] = lambda: {"sub": UID, "role": "user"}
    try:
        padded = "  " + "x" * 200 + "  "                 # 200 real chars: valid
        assert client.get("/api/v1/search/", params={"q": padded}).status_code == 200
        e = raises(AppError, ss.search, "x" * 201)
        assert e.status_code == 400 and "200" in e.body["error"]
        assert client.get("/api/v1/search/", params={"q": "x" * 1001}).status_code == 400
    finally:
        app.dependency_overrides.clear()
        restore()

def test_role_roadmaps():
    qa = ROADMAPS["quality-assurance"]  # loading already validated every file
    ids = [n["id"] for s in qa["sections"] for n in s["nodes"]]
    assert score(qa, {}) == 0 and score(qa, {i: "done" for i in ids}) == 100
    assert score(qa, {i: "doing" for i in ids}) == 0
    assert score(qa, {"gone-from-file": "done"}) == 0  # stale progress rows are ignored
    must = next(n["id"] for s in qa["sections"] for n in s["nodes"] if n["priority"] == "must")
    opt = next(n["id"] for s in qa["sections"] for n in s["nodes"] if n["priority"] == "optional")
    assert score(qa, {must: "done"}) > score(qa, {opt: "done"})  # must-know weighs more
    bad = {**qa, "sections": [{"id": "s", "title": "S", "nodes": [
        {"id": "a", "title": "A", "summary": "x", "priority": "must",
         "resources": [{"title": "t", "url": "javascript:alert(1)"}]}]}]}
    raises(ValueError, validate_roadmap, bad, "quality-assurance")
    raises(ValueError, validate_roadmap, qa, "other-slug")
    dup = {**qa, "sections": [{"id": "s", "title": "S", "nodes": [qa["sections"][0]["nodes"][0]] * 2}]}
    raises(ValueError, validate_roadmap, dup, "quality-assurance")
    assert ProgressSchema(node_id="sdlc", status=None).status is None
    raises(ValidationError, ProgressSchema, node_id="sdlc", status="skipped")
    raises(ValidationError, ProgressSchema, node_id="x" * 61, status="done")
    assert client.get("/api/v1/roadmaps/").status_code == 401
    assert client.put("/api/v1/roadmaps/quality-assurance/progress",
                      json={"node_id": "sdlc", "status": "done"}).status_code == 401


def test_feedback():
    f = FeedbackSchema(kind="bug", message="  Save button \x00does nothing  ", page=" /roadmaps/qa ")
    assert f.message == "Save button does nothing" and f.page == "/roadmaps/qa"
    assert FeedbackSchema(kind="suggestion", message="x" * 10, page="   ").page is None
    assert FeedbackSchema(kind="suggestion", message="x" * 10).page is None
    assert len(FeedbackSchema(kind="bug", message="x" * 10, page="/" + "a" * 400).page) == 300
    raises(ValidationError, FeedbackSchema, kind="bug", message="   too short  ")
    raises(ValidationError, FeedbackSchema, kind="bug", message="x" * 2001)
    raises(ValidationError, FeedbackSchema, kind="praise", message="x" * 20)
    assert client.post("/api/v1/feedback/", json={"kind": "bug", "message": "x" * 20}).status_code == 401
    assert client.get("/api/v1/admin/feedback").status_code == 401
    assert client.patch(f"/api/v1/admin/feedback/{UID}", json={"status": "resolved"}).status_code == 401


if __name__ == "__main__":
    tests = [(n, f) for n, f in globals().items() if n.startswith("test_")]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"PASS  {name}")
        except Exception as e:
            failed += 1
            print(f"FAIL  {name}: {type(e).__name__}: {e}")
    print("\n" + ("ALL PASSED" if not failed else f"{failed} FAILED"))
    raise SystemExit(1 if failed else 0)
