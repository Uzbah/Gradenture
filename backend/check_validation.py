"""Offline checks for validation + authz guards — python check_validation.py

No server and no database needed (requests are rejected before any query).
Also collectable by pytest if it is ever installed. The smoke_*.py scripts
cover the DB-backed flows against a live dev server.
"""
import logging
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
from src.services.roadmap_service import ROADMAPS, contribution_node_id, merge, score, validate_roadmap
from src.schemas.roadmap_schema import ContributionSchema
from src.schemas.admin_schema import ModerateSchema
from src.services.admin_service import moderate_contribution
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
    # a field's main roadmap is listed before its specialisations (dashboard + mock interview default to it)
    ai = [s for s, r in ROADMAPS.items() if r["domain"] == "data-science-ai"]
    assert ai[0] == "ai-engineering" and {"agentic-ai", "computer-vision"} <= set(ai[1:])
    # Software Engineering has only a specialisation, which must never become a student's default by itself
    assert [r.get("specialization") for r in ROADMAPS.values() if r["domain"] == "software-engineering"] == [True]
    assert ProgressSchema(node_id="sdlc", status=None).status is None
    raises(ValidationError, ProgressSchema, node_id="sdlc", status="skipped")
    raises(ValidationError, ProgressSchema, node_id="x" * 61, status="done")
    assert client.get("/api/v1/roadmaps/").status_code == 401
    assert client.put("/api/v1/roadmaps/quality-assurance/progress",
                      json={"node_id": "sdlc", "status": "done"}).status_code == 401



def test_roadmap_contributions():
    qa = ROADMAPS["quality-assurance"]
    first = qa["sections"][0]
    row = lambda i, after, created: {  # noqa: E731
        "id": f"{i}0000000-0000-4000-8000-000000000000", "section_id": first["id"], "after_node": after,
        "title": f"T{i}", "summary": "s", "priority": "good", "topics": [], "resource_title": None,
        "resource_url": "https://example.com/x" if i == 1 else None, "created_at": created}
    anchor = first["nodes"][0]["id"]
    merged = merge(qa, [row(1, anchor, "1"), row(2, anchor, "2"), row(3, None, "3"),
                        {**row(4, None, "4"), "section_id": "gone"}])
    ids = [n["id"] for n in merged["sections"][0]["nodes"]]
    c1, c2, c3 = (contribution_node_id(row(i, None, "")["id"]) for i in (1, 2, 3))
    assert ids[:3] == [anchor, c1, c2] and ids[-1] == c3  # after its anchor, in submission order; else at the end
    assert len(ids) == len(first["nodes"]) + 3  # a row whose step left the file is skipped
    assert len(qa["sections"][0]["nodes"]) == len(first["nodes"])  # the loaded file is untouched
    node = merged["sections"][0]["nodes"][1]
    assert node["community"] and node["resources"][0]["url"] == "https://example.com/x"
    assert c1.startswith("c-") and len(c1) == 14
    every = [n["id"] for s in merged["sections"] for n in s["nodes"]]
    assert score(merged, {i: "done" for i in every}) == 100 and score(merged, {c1: "done"}) > 0

    ok = ContributionSchema(section_id="foundations", title="  Testing   uploads ",
                            summary="x" * 30, topics=[" a ", "", "b"], resource_url=" ")
    assert ok.title == "Testing uploads" and ok.topics == ["a", "b"] and ok.resource_url is None
    assert ok.priority == "good" and ok.after_node is None
    raises(ValidationError, ContributionSchema, section_id="s", title="ab", summary="x" * 30)
    raises(ValidationError, ContributionSchema, section_id="s", title="abc", summary="too short")
    raises(ValidationError, ContributionSchema, section_id="s", title="abc", summary="x" * 30,
           resource_url="javascript:alert(1)")
    raises(ValidationError, ContributionSchema, section_id="s", title="abc", summary="x" * 30,
           resource_url="http://example.com")
    raises(ValidationError, ContributionSchema, section_id="s", title="abc", summary="x" * 30, topics=["t"] * 9)
    raises(ValidationError, ContributionSchema, section_id="s", title="abc", summary="x" * 30, priority="urgent")
    # no resubmit flow for topics: needs_edit is refused before any DB call
    raises(AppError, moderate_contribution, {"sub": UID}, UID, ModerateSchema(status="needs_edit"))
    assert client.post("/api/v1/roadmaps/quality-assurance/contributions",
                       json={"section_id": "foundations", "title": "abc", "summary": "x" * 30}).status_code == 401
    assert client.patch(f"/api/v1/admin/contributions/{UID}", json={"status": "approved"}).status_code == 401


def test_mock_specialisation_skips_field_bank():
    """The bank is per field, so a Computer Vision interview must not draw its general AI questions."""
    from unittest.mock import MagicMock, patch
    from src.services import mock_service as ms
    db = MagicMock()
    with patch.object(ms, "supabase", db), patch.object(ms, "get_session", lambda u, i: None), \
            patch.object(ms, "_map_topics", side_effect=AssertionError("no bank question to map")):
        ms.start({"sub": UID, "role": "admin"}, "computer-vision", None)
    assert "question_bank" not in [c.args[0] for c in db.table.call_args_list]
    turns = next(c.args[0] for c in db.table().insert.call_args_list if isinstance(c.args[0], list))
    must = {n["id"] for s in ROADMAPS["computer-vision"]["sections"] for n in s["nodes"] if n["priority"] == "must"}
    assert len(turns) == 5 and all(t["node_id"] in must and t["question_bank_id"] is None for t in turns)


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


def _log_record(name, msg, args=(), level=logging.WARNING, exc=None):
    exc_info = (type(exc), exc, exc.__traceback__) if exc else None
    return logging.LogRecord(name, level, __file__, 1, msg, args, exc_info)


def _raise_in(func_name):
    """An exception whose innermost frame is a function called func_name."""
    ns = {}
    # compiled as if it lived in backend/, so it counts as "our code" for grouping
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "src", f"{func_name}_fake.py")
    exec(compile(f"def {func_name}(v):\n    return 1 / v", path, "exec"), ns)
    try:
        ns[func_name](0)
    except ZeroDivisionError as e:
        return e


def test_issue_grouping_and_scrubbing():
    from src.services.issues_service import fingerprint, to_issue
    a = _log_record("src.services.auth_helpers", "rollback failed for %s", ("user-a",))
    b = _log_record("src.services.auth_helpers", "rollback failed for %s", ("user-b",))
    c = _log_record("src.services.auth_helpers", "role sync failed for %s", ("user-a",))
    assert fingerprint(a) == fingerprint(b) != fingerprint(c)  # template groups, args don't split
    e1, e2 = _raise_in("analyze"), _raise_in("analyze")
    assert fingerprint(_log_record("main", e1, level=logging.ERROR, exc=e1)) == \
        fingerprint(_log_record("main", e2, level=logging.ERROR, exc=e2))
    e3 = _raise_in("embed")
    assert fingerprint(_log_record("main", e1, exc=e1)) != fingerprint(_log_record("main", e3, exc=e3))

    issue = to_issue(_log_record("main", e1, level=logging.ERROR, exc=e1))
    assert issue["p_level"] == "error" and issue["p_message"].startswith("ZeroDivisionError")
    assert "Traceback" in issue["p_detail"]
    leak = to_issue(_log_record("x", "send to %s with %s", ("ali@uni.edu.pk", "eyJhbGc.eyJzdWIi.c2lnbmF0dXJl")))
    assert leak["p_level"] == "warning"
    assert "ali@uni.edu.pk" not in leak["p_message"] and "[email]" in leak["p_message"]
    assert "eyJ" not in leak["p_message"] and "[token]" in leak["p_message"]
    assert len(to_issue(_log_record("x", "y" * 5000))["p_message"]) == 2000


def test_issue_handler_never_breaks_or_loops():
    from src.services.issues_service import IssueHandler
    seen = []
    h = IssueHandler(lambda issue: seen.append(issue["p_source"]))
    for name in ("httpx", "postgrest._sync", "supabase", "slowapi", "src.services.issues_service"):
        h.emit(_log_record(name, "noise"))  # the DB/HTTP clients and rate-limit hits are never issues
    h.emit(_log_record("src.services.email_service", "Email send failed (%s): %s", ("s", "e")))
    h.emit(_log_record("x", "bad args %s %s", ("only-one",)))  # broken format args must not raise
    for _ in range(200):
        if len(seen) == 2:
            break
        time.sleep(0.01)
    assert seen == ["src.services.email_service", "x"], seen

    def broken_sink(issue):
        raise RuntimeError("db down")
    IssueHandler(broken_sink).emit(_log_record("x", "boom"))  # a failing write is swallowed


def test_issue_alerts_skip_email_failures():
    from types import SimpleNamespace as NS
    import src.config.supabase as cfg
    from src.services import email_service, issues_service
    log, sent = [], []
    saved = (cfg.supabase, email_service.send_issue_alert)
    cfg.supabase = NS(rpc=lambda name, params: _FakeQuery(log, {"alert": True, "count": 1}),
                      table=lambda name: _FakeQuery(log, [{"email": "boss@x.com"}]))
    email_service.send_issue_alert = lambda to, issue, count: sent.append((to, issue["p_source"]))
    try:
        issues_service.record({"p_source": "src.services.email_service", "p_level": "error", "p_message": "m"})
        assert sent == []  # a failed email never triggers another email
        issues_service.record({"p_source": "main", "p_level": "error", "p_message": "m"})
        assert sent == [(["boss@x.com"], "main")]
    finally:
        cfg.supabase, email_service.send_issue_alert = saved


def test_issues_admin_only():
    from src.schemas.admin_schema import IssueActionSchema
    assert IssueActionSchema(status="resolved").status == "resolved"
    raises(ValidationError, IssueActionSchema, status="ignored")
    assert client.get("/api/v1/admin/issues").status_code == 401
    assert client.get("/api/v1/admin/health").status_code == 401
    assert client.patch(f"/api/v1/admin/issues/{UID}", json={"status": "resolved"}).status_code == 401


def test_tour_seen_requires_auth():
    assert client.post("/api/v1/users/me/tour-seen").status_code == 401


def test_evaluation():
    from types import SimpleNamespace as NS
    from src.services import evaluation_service as ev
    from src.services.prep_service import TOPICS
    for field, qs in ev.KNOWLEDGE.items():
        assert len(qs) == 5 and len({q["id"] for q in qs}) == 5, field
        for q in qs:  # every question has a valid answer and points at a topic that exists
            assert 0 <= q["answer"] < len(q["options"])
            if "node" in q:
                assert q["node"] in {n["id"] for s in ROADMAPS[ev._field_roadmaps(field)[0]]["sections"] for n in s["nodes"]}, q["id"]
            else:
                assert q["topic"] in TOPICS[field], q["id"]

    def answers(field, right):
        out = {q["id"]: 0 for q in ev._situation(field)}
        for i, q in enumerate(ev.KNOWLEDGE.get(field, [])):
            out[q["id"]] = q["answer"] if i < right else len(q["options"])  # the last option = don't know
        return out
    ai = "data-science-ai"
    assert all(set(q) == {"id", "text", "options"} for q in ev.questions_for(ai))  # answers never leave the server
    assert [ev.grade(ai, answers(ai, n))["level"] for n in range(6)] == ["beginner"] * 2 + ["intermediate"] * 2 + ["advanced"] * 2
    assert ev.grade(ai, answers(ai, 5))["weak"] == []
    assert ev.grade(ai, answers(ai, 0))["weak"][0] == {
        "title": "Overfitting, underfitting and regularization", "roadmap": "ai-engineering", "node_id": "overfitting"}
    cv = ev._field_roadmaps(ai).index("computer-vision")
    assert ev.grade(ai, {**answers(ai, 5), "role": cv})["roadmap"] == "computer-vision"
    assert ev.grade(ai, {**answers(ai, 5), "role": len(ev._field_roadmaps(ai))})["roadmap"] == "ai-engineering"  # not sure
    sw, other_role = "software-engineering", len(ev._field_roadmaps("software-engineering"))
    se = ev.grade(sw, {**answers(sw, 0), "role": other_role})
    assert se["roadmap"] is None and len(se["weak"]) == 4  # DevOps only if picked; two questions share a topic
    assert ev.grade(sw, {**answers(sw, 0), "role": 0})["roadmap"] == "devops-aws"
    other = ev.grade("accounting", answers("accounting", 0))  # no knowledge check: no level
    assert (other["level"], other["total"]) == (None, 0)
    raises(AppError, ev.grade, ai, {})
    raises(AppError, ev.grade, ai, {**answers(ai, 5), "worry": 99})
    raises(AppError, ev.grade, ai, {**answers(ai, 5), "worry": -1})

    log, saved = [], (ev.supabase, ev._get_user_domain)
    ev.supabase = NS(table=lambda name: _FakeQuery(log, []))
    try:
        for field, level in ((ai, "advanced"), ("accounting", None)):
            log.clear(); ev._get_user_domain = lambda uid: (UID, field)
            ev.submit({"sub": UID}, answers(field, 5))
            written = _written(log, "update")
            assert written.get("skill_level") == level and written["evaluation"]["domain_id"] == UID
            assert ("eq", ("id", UID)) in log  # only the caller's row
    finally:
        ev.supabase, ev._get_user_domain = saved
    assert client.get("/api/v1/users/me/evaluation").status_code == 401
    assert client.post("/api/v1/users/me/evaluation", json={"answers": {}}).status_code == 401


def test_streak():
    from datetime import date, timedelta
    from src.services.activity_service import streak
    sat = date(2026, 12, 12)  # a Saturday
    days = lambda *ago: {sat - timedelta(days=n) for n in ago}
    s = streak(days(0, 1, 2, 5, 6, 7, 8), sat)
    assert (s["current"], s["best"], s["active_today"]) == (3, 4, True)
    assert s["week"] == [True, False, False, True, True, True, False] and s["today_index"] == 5
    assert streak(days(1, 2), sat)["current"] == 2       # today still open: yesterday's run counts
    assert streak(days(2, 3), sat)["current"] == 0       # missed yesterday: broken
    assert streak(set(), sat) == {"current": 0, "best": 0, "active_today": False, "week": [False] * 7, "today_index": 5}
    assert client.get("/api/v1/users/me/streak").status_code == 401


def test_activity_recorded_once_per_day_on_writes_only():
    from types import SimpleNamespace as NS
    from src.services import activity_service as act
    log, saved = [], act.supabase
    act.supabase = NS(table=lambda name: _FakeQuery(log, []))
    act._recorded.clear()
    try:
        act.record(UID, "GET", "/api/v1/prep/")
        act.record(UID, "POST", "/api/v1/auth/refresh")
        act.record(UID, "PATCH", "/api/v1/users/onboarding")
        assert log == []
        act.record(UID, "PATCH", "/api/v1/prep/")
        act.record(UID, "POST", "/api/v1/applications/")
        assert [n for n, _ in log].count("upsert") == 1
        act.supabase = NS(table=lambda name: (_ for _ in ()).throw(RuntimeError("db down")))
        act._recorded.clear()
        act.record(UID, "POST", "/api/v1/applications/")  # must not raise
    finally:
        act.supabase = saved
        act._recorded.clear()


def test_get_me_creates_profile_on_first_google_sign_in():
    from types import SimpleNamespace as NS
    from src.services import users_service as us
    log, rows = [], iter([None, {"id": UID, "onboarding_complete": False}])
    saved = (us.supabase, us.maybe_row)
    us.supabase = NS(table=lambda name: _FakeQuery(log, []))
    us.maybe_row = lambda q: next(rows)
    try:
        assert us.get_me({"sub": UID, "email": "New@Example.test"})["data"]["id"] == UID
        upsert = [a for n, a in log if n == "upsert"]
        assert upsert == [({"id": UID, "email": "new@example.test", "role": "user", "onboarding_complete": False},)]
        log.clear(); us.maybe_row = lambda q: {"id": UID}
        us.get_me({"sub": UID, "email": "x@example.test"})
        assert not any(n == "upsert" for n, _ in log)  # existing users are never rewritten
        us.maybe_row = lambda q: None
        raises(AppError, us.get_me, {"sub": UID})      # no email in the token: no row made
    finally:
        us.supabase, us.maybe_row = saved


def test_mock_interview_helpers():
    import random
    from pydantic import ValidationError
    from src.schemas.mock_schema import AnswerSchema
    from src.services import mock_service as m
    bank = [{"id": f"q{i}", "question_text": f"Question number {i}?", "company_id": "c1" if i < 3 else "c2"}
            for i in range(6)]
    nodes = [{"id": "n-good", "title": "Feature engineering", "priority": "good"},
             {"id": "n-must", "title": "RAG and vector databases", "priority": "must"}]
    picked = m.pick_questions(bank, "c1", {"q0"}, nodes, rng=random.Random(1))
    ids = [p["question_bank_id"] for p in picked]
    assert len(picked) == 5 and set(ids[:2]) == {"q1", "q2"} and ids[2] == "q0"  # company first, unseen first
    few = m.pick_questions(bank[:2], None, set(), nodes, rng=random.Random(1))
    assert [p["node_id"] for p in few[2:]][:1] == ["n-must"] and few[2]["question_bank_id"] is None  # topped up, must first
    assert m.topic_question("The ML project lifecycle") == "Can you explain the ML project lifecycle?"
    assert m.topic_question("AI vs ML") == "Can you explain AI vs ML?"

    score, fb, follow = m.clean_grade({"correctness": 14, "depth": "7", "clarity": None, "missing": ["a", 5, "", {}],
                                       "went_well": "ok", "better_answer": "x" * 2000, "follow_up": "Why use HNSW here?"},
                                      skipped=False, allow_follow_up=True)
    assert (fb["correctness"], fb["depth"], fb["clarity"]) == (10, 7, 0) and score == 7
    assert fb["missing"] == ["a", "5"] and len(fb["better_answer"]) == 1500 and follow == "Why use HNSW here?"
    assert m.clean_grade({"correctness": 9, "follow_up": "Why use HNSW here?"}, False, False)[2] is None
    s0, fb0, f0 = m.clean_grade({"correctness": 9, "went_well": "x", "follow_up": "Why use HNSW here?"}, True, True)
    assert s0 == 0 and fb0["went_well"] == "" and f0 is None                  # skipped: 0, no follow-up
    assert m.clean_grade("not json", False, True)[0] == 0                      # garbage never raises

    rep = m.report([{"node_id": "a", "score": 9}, {"node_id": "a", "score": 7}, {"node_id": "b", "score": 3},
                    {"node_id": None, "score": 5}, {"node_id": "b", "score": None}], {"a": "RAG", "b": "Tokens"})
    assert rep["score"] == 60 and [t["node_id"] for t in rep["strong"]] == ["a"] and rep["weak"][0]["title"] == "Tokens"
    assert m.report([], {})["score"] == 0

    assert AnswerSchema(answer="  RAG retrieves context  ").answer == "RAG retrieves context"
    assert AnswerSchema(answer="", skipped=True).skipped
    raises(ValidationError, AnswerSchema, answer=" ")
    raises(ValidationError, AnswerSchema, answer="x" * 4001)


def test_mock_routes_need_auth():
    from fastapi.testclient import TestClient
    from main import app
    c = TestClient(app)
    assert c.get("/api/v1/mock/").status_code == 401
    assert c.post("/api/v1/mock/sessions", json={"roadmap": "ai-engineering"}).status_code == 401


def test_mock_ai_fails_over_to_backup_model():
    from types import SimpleNamespace
    from src.dependencies.exceptions import AppError
    from src.services import mock_service as m, resume_service
    calls = []
    def client(fail_models):
        def generate_content(model, contents, config):
            calls.append(model)
            if model in fail_models:
                raise RuntimeError("503 UNAVAILABLE")
            return SimpleNamespace(text='{"correctness": 7}')
        return SimpleNamespace(models=SimpleNamespace(generate_content=generate_content))
    real = resume_service._get_client
    try:
        resume_service._get_client = lambda: client({m.MOCK_MODEL})
        assert m._ai("x") == {"correctness": 7} and calls == [m.MOCK_MODEL, resume_service.DEFAULT_MODEL]
        calls.clear(); resume_service._get_client = lambda: client({m.MOCK_MODEL, resume_service.DEFAULT_MODEL})
        try:
            m._ai("x"); assert False, "expected AppError"
        except AppError as e:
            assert e.status_code == 502 and len(calls) == 2
    finally:
        resume_service._get_client = real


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
