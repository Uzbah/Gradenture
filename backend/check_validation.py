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
from src.schemas.question_schema import QuestionSchema
from src.schemas.sandbox_schema import Difficulty, SceneSchema
from src.schemas.user import OnboardingSchema
from src.routers.prep import TopicSchema
from src.services.prep_service import effective_topics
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
