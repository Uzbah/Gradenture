import os
from datetime import datetime, timezone

from src.config.supabase import maybe_row, supabase
from src.dependencies.exceptions import AppError
from src.schemas.admin_schema import FlagActionSchema, IssueActionSchema, ModerateSchema, UpdateRoleSchema
from src.schemas.feedback_schema import FeedbackActionSchema
from src.schemas.company_schema import (
    CompanyAdminCreateSchema,
    CompanyEditDecisionSchema,
    CompanyManagerGrantSchema,
    CompanyMergeSchema,
    CompanyUpdateSchema,
)
from src.services.companies_service import _slug
from src.services import email_service, roadmap_service
from src.services.auth_helpers import invalidate_ban_cache
from src.utils.sanitize import clean_text

_FLAG_TABLES = {"question": "interview_questions", "review": "interview_reviews"}

# Every interview_questions column admins need, but not "*": that would also
# ship the embedding (768 floats) and search tsvector on every queue load.
QUESTION_ADMIN_COLUMNS = (
    "id, submitted_by, domain_id, company_id, role_title, question_text, question_type, "
    "difficulty, asked_date, notes, is_anonymous, status, admin_note, reviewed_by, "
    "reviewed_at, upvotes, created_at, updated_at"
)


def _audit(
    actor_id: str,
    action: str,
    target_type: str,
    target_id: str | None,
    detail: dict | None = None,
) -> None:
    """Every admin mutation records here. Failures surface loudly, by design."""
    supabase.table("admin_audit_log").insert({
        "actor_id":    actor_id,
        "action":      action,
        "target_type": target_type,
        "target_id":   target_id,
        "detail":      detail,
    }).execute()


def _email_of(user_id: str | None) -> str | None:
    """Recipient for a notification; None when the user is gone (submitted_by is SET NULL)."""
    if not user_id:
        return None
    row = maybe_row(supabase.table("users").select("email").eq("id", user_id))
    return row["email"] if row else None


def get_queue() -> dict:
    questions = (
        supabase.table("interview_questions")
        .select(QUESTION_ADMIN_COLUMNS)
        .eq("status", "pending")
        .order("created_at")
        .execute()
    ).data

    reviews = (
        supabase.table("interview_reviews")
        .select("*")
        .eq("status", "pending")
        .order("created_at")
        .execute()
    ).data

    companies = (
        supabase.table("companies")
        .select("*")
        .eq("status", "pending")
        .order("created_at")
        .execute()
    ).data

    contributions = (
        supabase.table("roadmap_contributions")
        .select(f"{roadmap_service.CONTRIBUTION_COLUMNS}, created_at")
        .eq("status", "pending")
        .order("created_at")
        .execute()
    ).data
    for c in contributions:  # where it would go, in words, so the admin can judge the placement
        r = roadmap_service.ROADMAPS.get(c["roadmap"])
        r = roadmap_service.merge(r, roadmap_service._approved(c["roadmap"])) if r else None
        section = next((s for s in r["sections"] if s["id"] == c["section_id"]), None) if r else None
        after = next((n for n in section["nodes"] if n["id"] == c["after_node"]), None) if section else None
        c["roadmap_title"] = r["title"] if r else c["roadmap"]
        c["section_title"] = section["title"] if section else c["section_id"]
        c["after_title"] = after["title"] if after else None

    return {"data": {"questions": questions, "reviews": reviews, "companies": companies,
                     "contributions": contributions}}



def similar_questions(question_id: str) -> dict:
    """Likely duplicates of a queued question (approved/pending community + bank).

    Read-only, so no _audit. indexed=False means the question has no embedding
    yet (Gemini was down at submit) — not "no duplicates".
    """
    row = maybe_row(
        supabase.table("interview_questions").select("id, embedding").eq("id", question_id)
    )
    if not row:
        raise AppError(404, {"error": "Question not found"})
    if row["embedding"] is None:
        return {"data": [], "indexed": False}
    result = supabase.rpc("similar_questions", {"qid": question_id}).execute()
    return {"data": result.data, "indexed": True}

def _moderate(
    user: dict, kind: str, table: str, text_col: str, item_id: str, data: ModerateSchema,
    target_type: str | None = None,  # audit log type, when `kind` (shown to people) has spaces
) -> dict:
    """pending -> approved | rejected | needs_edit, and only from pending.

    Re-moderating a decided item (rejected -> approved, approved -> needs_edit)
    would bypass the lifecycle and re-send the decision email.
    """
    item = maybe_row(
        supabase.table(table).select(f"submitted_by, status, {text_col}").eq("id", item_id)
    )
    if not item:
        raise AppError(404, {"error": f"{kind.capitalize()} not found"})
    if item["status"] != "pending":
        raise AppError(409, {"error": f"Only pending {kind}s can be moderated (this one is {item['status']})"})

    admin_note = clean_text(data.admin_note or "")

    result = (
        supabase.table(table).update({
            "status":      data.status,
            "admin_note":  admin_note or None,
            "reviewed_by": user["sub"],
            "reviewed_at": "now()",
        })
        .eq("id", item_id)
        .eq("status", "pending")   # another admin decided it in the meantime
        .execute()
    )
    if not result.data:
        raise AppError(409, {"error": f"This {kind} was already moderated"})

    # ponytail: update and audit are two calls, not one transaction; an audit
    # failure 500s loudly after the change. Move both into one RPC if that bites.
    target_type = target_type or kind
    _audit(user["sub"], f"{target_type}_{data.status}", target_type, item_id, {"note": admin_note or None})
    email_service.send_moderation_decision(
        _email_of(item["submitted_by"]), kind, item[text_col], data.status, admin_note
    )
    return {"message": f"{kind.capitalize()} {data.status}"}


def moderate_question(user: dict, question_id: str, data: ModerateSchema) -> dict:
    return _moderate(user, "question", "interview_questions", "question_text", question_id, data)


def moderate_contribution(user: dict, contribution_id: str, data: ModerateSchema) -> dict:
    # No resubmit flow for roadmap topics, so "needs_edit" would strand the row: reject with a note instead.
    if data.status == "needs_edit":
        raise AppError(400, {"error": "Roadmap topics can only be approved or rejected"})
    return _moderate(user, "roadmap topic", "roadmap_contributions", "title", contribution_id, data,
                     target_type="roadmap_contribution")


def moderate_review(user: dict, review_id: str, data: ModerateSchema) -> dict:
    return _moderate(user, "review", "interview_reviews", "review_text", review_id, data)


def moderate_company(
    user: dict, company_id: str, data: CompanyUpdateSchema | None = None
) -> dict:
    before = maybe_row(
        supabase.table("companies").select("status, submitted_by").eq("id", company_id)
    )
    if not before:
        raise AppError(404, {"error": "Company not found"})

    fields = data.model_dump(exclude_none=True) if data else {}
    # An empty body still just approves, keeping the queue's behaviour.
    fields.setdefault("status", "approved")
    if "name" in fields:
        _check_new_name(fields, company_id)

    result = (
        supabase.table("companies").update(fields).eq("id", company_id).execute()
    )
    company = result.data[0]

    action = "company_updated" if len(fields) > 1 else "company_approved"
    _audit(user["sub"], action, "company", company_id, fields)
    if before["status"] == "pending" and company["status"] == "approved":
        email_service.send_company_approved(_email_of(before.get("submitted_by")), company["name"])
    return {"message": "Company updated", "data": company}


def _check_new_name(fields: dict, company_id: str | None = None) -> None:
    """Normalise a renamed company and refuse a slug another company holds
    (the UNIQUE constraint would otherwise surface as a 500)."""
    fields["name"] = clean_text(fields["name"]).strip()
    if not fields["name"] or len(fields["name"]) > 100:
        raise AppError(400, {"errors": {"name": ["must be 1-100 characters"]}})
    fields["slug"] = _slug(fields["name"])
    clash = (
        supabase.table("companies").select("id").eq("slug", fields["slug"]).limit(1).execute().data
    )
    if clash and clash[0]["id"] != company_id:
        raise AppError(409, {"error": "Another company already has that name"})


def list_companies(
    page: int = 1, limit: int = 20, q: str | None = None, status: str | None = None
) -> dict:
    """Admin view: every company, not only approved ones."""
    page = max(1, page)
    limit = min(50, max(1, limit))
    offset = (page - 1) * limit

    query = supabase.table("companies").select("*", count="exact")
    if q:
        query = query.ilike("name", f"%{q}%")
    if status:
        query = query.eq("status", status)

    result = query.order("name").range(offset, offset + limit - 1).execute()
    return {"data": result.data, "count": result.count}


def create_company(user: dict, data: CompanyAdminCreateSchema) -> dict:
    fields = data.model_dump(exclude_none=True)
    _check_new_name(fields)
    name = fields["name"]

    result = supabase.table("companies").insert({
        **fields,
        "status": "approved",   # admin-created companies skip the queue
    }).execute()

    company = result.data[0]
    _audit(user["sub"], "company_created", "company", company["id"], {"name": name})
    return {"data": company, "message": "Company created"}


def merge_companies(user: dict, company_id: str, data: CompanyMergeSchema) -> dict:
    """Move all content off company_id onto into_id, then delete the duplicate."""
    if company_id == data.into_id:
        raise AppError(400, {"error": "Cannot merge a company into itself"})

    loser = maybe_row(supabase.table("companies").select("*").eq("id", company_id))
    winner = maybe_row(supabase.table("companies").select("*").eq("id", data.into_id))
    if not loser or not winner:
        raise AppError(404, {"error": "Company not found"})

    # Only these tables reference companies.id; applications store a name.
    # ponytail: a question_bank row already on the survivor with the same text
    # makes the move hit question_bank_unique (500); dedupe first if that happens.
    moved = {}
    for table in ("interview_questions", "interview_reviews", "question_bank"):
        rows = (
            supabase.table(table)
            .update({"company_id": data.into_id})
            .eq("company_id", company_id)
            .execute()
        ).data
        moved[table] = len(rows or [])

    supabase.table("companies").delete().eq("id", company_id).execute()

    _audit(user["sub"], "company_merged", "company", data.into_id,
           {"merged_from": company_id, "merged_name": loser["name"], **moved})
    return {"message": f"Merged {loser['name']} into {winner['name']}", "data": moved}


def list_flags() -> dict:
    flags = (
        supabase.table("content_flags")
        .select("*")
        .eq("status", "open")
        .order("created_at")
        .execute()
    ).data

    # ponytail: one lookup per flag — open flags are few. Batch per content_type if the queue grows.
    for flag in flags:
        row = (
            supabase.table(_FLAG_TABLES[flag["content_type"]])
            .select(QUESTION_ADMIN_COLUMNS if flag["content_type"] == "question" else "*")
            .eq("id", flag["content_id"])
            .limit(1)
            .execute()
        )
        flag["content"] = row.data[0] if row.data else None

    return {"data": flags}


def resolve_flag(user: dict, flag_id: str, data: FlagActionSchema) -> dict:
    result = (
        supabase.table("content_flags")
        .update({"status": data.status})
        .eq("id", flag_id)
        .eq("status", "open")
        .execute()
    )
    if not result.data:
        raise AppError(404, {"error": "Open flag not found"})

    _audit(user["sub"], f"flag_{data.status}", "flag", flag_id)
    return {"message": f"Flag {data.status}"}


def list_feedback(status: str = "open") -> dict:
    # shortcut: newest 100 only; add paging if the inbox outgrows that
    rows = (
        supabase.table("feedback")
        .select("id, user_id, kind, message, page, status, created_at, users(email, full_name)")
        .eq("status", status)
        .order("created_at", desc=True)
        .limit(100)
        .execute()
    ).data
    return {"data": rows}


def set_feedback_status(user: dict, feedback_id: str, data: FeedbackActionSchema) -> dict:
    result = supabase.table("feedback").update({"status": data.status}).eq("id", feedback_id).execute()
    if not result.data:
        raise AppError(404, {"error": "Feedback not found"})
    _audit(user["sub"], f"feedback_{data.status}", "feedback", feedback_id)
    return {"message": f"Feedback marked {data.status}"}


ISSUE_COLUMNS = "id, level, source, message, detail, count, status, first_seen, last_seen, resolved_at"


def list_issues(status: str = "open") -> dict:
    """Platform issues (issues_service), most recent first."""
    # shortcut: newest 100 only; issues are grouped, so that is 100 distinct failures
    rows = (
        supabase.table("platform_issues").select(ISSUE_COLUMNS)
        .eq("status", status).order("last_seen", desc=True).limit(100).execute()
    ).data
    return {"data": rows}


def set_issue_status(user: dict, issue_id: str, data: IssueActionSchema) -> dict:
    resolved_at = datetime.now(timezone.utc).isoformat() if data.status == "resolved" else None
    result = (
        supabase.table("platform_issues")
        .update({"status": data.status, "resolved_at": resolved_at}).eq("id", issue_id).execute()
    )
    if not result.data:
        raise AppError(404, {"error": "Issue not found"})
    _audit(user["sub"], f"issue_{data.status}", "issue", issue_id)
    return {"message": f"Issue marked {data.status}"}


QUEUE_STALE_HOURS = 48  # a pending submission older than this is flagged as waiting too long


def _count(query) -> int:
    return query.execute().count or 0


def platform_health() -> dict:
    """Problems that never log an error: missing keys, unindexed questions, a stale queue."""
    def head(table: str):
        return supabase.table(table).select("id", count="exact", head=True)

    unindexed = (
        _count(head("interview_questions").is_("embedding", "null").in_("status", ["approved", "pending"]))
        + _count(head("question_bank").is_("embedding", "null"))
    )
    pending = [
        r[0]["created_at"] for r in (
            supabase.table(t).select("created_at").eq("status", "pending")
            .order("created_at").limit(1).execute().data
            for t in ("interview_questions", "interview_reviews", "companies")
        ) if r
    ]
    oldest = min((datetime.fromisoformat(c) for c in pending), default=None)
    waiting_h = (datetime.now(timezone.utc) - oldest).total_seconds() / 3600 if oldest else 0
    flags = _count(head("content_flags").eq("status", "open"))
    gemini = bool(os.getenv("GEMINI_API_KEY", "").strip())
    smtp = bool(os.getenv("SMTP_PASS", "").strip())

    checks = [
        {"key": "gemini", "label": "Gemini API key", "ok": gemini,
         "detail": "Set" if gemini else "Not set: resume analysis fails and search is keyword-only"},
        {"key": "email", "label": "Email sending", "ok": smtp,
         "detail": "SMTP_PASS set" if smtp else "SMTP_PASS not set: no emails or issue alerts are sent"},
        {"key": "embeddings", "label": "Search index", "ok": unindexed == 0,
         "detail": "Every question is indexed" if unindexed == 0 else
                   f"{unindexed} questions can't be found by meaning; run scripts/embed_questions.py --commit"},
        {"key": "queue", "label": "Moderation queue", "ok": waiting_h < QUEUE_STALE_HOURS,
         "detail": "Empty" if not oldest else f"Oldest item waiting {round(waiting_h)} h"},
        {"key": "flags", "label": "Flagged content", "ok": flags == 0,
         "detail": "None open" if flags == 0 else f"{flags} open flag{'s' if flags != 1 else ''}"},
    ]
    return {"data": checks}


def list_users(page: int = 1, limit: int = 20) -> dict:
    page = max(1, page)
    limit = min(50, max(1, limit))
    offset = (page - 1) * limit

    result = (
        supabase.table("users")
        .select("*", count="exact")
        .order("created_at", desc=True)
        .range(offset, offset + limit - 1)
        .execute()
    )
    return {"data": result.data, "count": result.count}


def _require_user(user_id: str) -> dict:
    row = maybe_row(supabase.table("users").select("id, role").eq("id", user_id))
    if not row:
        raise AppError(404, {"error": "User not found"})
    return row


def _require_can_discipline(actor: dict, target: dict) -> None:
    """Plain admins may only act on plain users. Otherwise an admin could ban
    every super admin and leave nobody able to manage roles."""
    if target["role"] != "user" and actor["role"] != "super_admin":
        raise AppError(403, {"error": "Only a super admin can do this to an admin"})


def update_user_role(actor: dict, user_id: str, data: UpdateRoleSchema) -> dict:
    # Keeps at least one super admin: the actor is one and cannot demote themselves.
    if user_id == actor["sub"] and data.role != "super_admin":
        raise AppError(400, {"error": "You cannot remove your own super admin role"})

    _require_user(user_id)
    supabase.table("users").update({"role": data.role}).eq("id", user_id).execute()
    supabase.auth.admin.update_user_by_id(
        user_id, {"user_metadata": {"role": data.role}}
    )

    _audit(actor["sub"], "role_updated", "user", user_id, {"role": data.role})
    return {"message": f"Role updated to {data.role}"}


def warn_user(actor: dict, user_id: str) -> dict:
    _require_can_discipline(actor, _require_user(user_id))
    _audit(actor["sub"], "user_warned", "user", user_id)
    email_service.send_warn(_email_of(user_id))
    return {"message": "Warning recorded"}


def suspend_user(actor: dict, user_id: str) -> dict:
    if user_id == actor["sub"]:
        raise AppError(400, {"error": "You cannot suspend yourself"})

    _require_can_discipline(actor, _require_user(user_id))
    supabase.auth.admin.update_user_by_id(user_id, {"ban_duration": "876600h"})
    # ponytail: display mirror — auth.users stays the source of truth for login blocking.
    supabase.table("users").update({"suspended_at": "now()"}).eq("id", user_id).execute()
    invalidate_ban_cache(user_id)

    _audit(actor["sub"], "user_suspended", "user", user_id)
    email_service.send_suspend(_email_of(user_id))
    return {"message": "User suspended"}


def unsuspend_user(actor: dict, user_id: str) -> dict:
    _require_can_discipline(actor, _require_user(user_id))
    supabase.auth.admin.update_user_by_id(user_id, {"ban_duration": "none"})
    supabase.table("users").update({"suspended_at": None}).eq("id", user_id).execute()
    invalidate_ban_cache(user_id)

    _audit(actor["sub"], "user_unsuspended", "user", user_id)
    return {"message": "User unsuspended"}


# --- company managers -------------------------------------------------------

def list_managers(company_id: str) -> dict:
    rows = (
        supabase.table("company_admins")
        .select("user_id, created_at, users!company_admins_user_id_fkey(email)")
        .eq("company_id", company_id)
        .execute()
    ).data
    return {"data": rows}


def grant_manager(user: dict, company_id: str, data: CompanyManagerGrantSchema) -> dict:
    if not maybe_row(supabase.table("companies").select("id").eq("id", company_id)):
        raise AppError(404, {"error": "Company not found"})

    # eq, not ilike: "_" is an ilike wildcard, so john_doe@ matched john.doe@.
    # Emails are stored lowercased at registration.
    target = maybe_row(
        supabase.table("users").select("id, email").eq("email", data.email.strip().lower())
    )
    if not target:
        raise AppError(404, {"error": "No user with that email"})

    if maybe_row(
        supabase.table("company_admins")
        .select("user_id")
        .eq("company_id", company_id)
        .eq("user_id", target["id"])
    ):
        raise AppError(409, {"error": "Already a manager of this company"})

    supabase.table("company_admins").insert({
        "company_id": company_id,
        "user_id":    target["id"],
        "granted_by": user["sub"],
    }).execute()

    _audit(user["sub"], "company_manager_granted", "company", company_id,
           {"user_id": target["id"], "email": target["email"]})
    return {"message": f"{target['email']} can now manage this company"}


def revoke_manager(user: dict, company_id: str, user_id: str) -> dict:
    result = (
        supabase.table("company_admins")
        .delete()
        .eq("company_id", company_id)
        .eq("user_id", user_id)
        .execute()
    )
    if not result.data:
        raise AppError(404, {"error": "Not a manager of this company"})

    _audit(user["sub"], "company_manager_revoked", "company", company_id,
           {"user_id": user_id})
    return {"message": "Manager access revoked"}


# --- company profile edit requests ------------------------------------------

def list_company_edits() -> dict:
    rows = (
        supabase.table("company_edit_requests")
        .select("*, companies(name)")
        .eq("status", "pending")
        .order("created_at")
        .execute()
    ).data
    return {"data": rows}


def decide_company_edit(
    user: dict, request_id: str, data: CompanyEditDecisionSchema
) -> dict:
    req = maybe_row(
        supabase.table("company_edit_requests")
        .select("*")
        .eq("id", request_id)
        .eq("status", "pending")
    )
    if not req:
        raise AppError(404, {"error": "Pending edit request not found"})

    if data.status == "approved":
        changes = dict(req["changes"])
        if "name" in changes:
            _check_new_name(changes, req["company_id"])
        supabase.table("companies").update(changes).eq("id", req["company_id"]).execute()

    admin_note = clean_text(data.admin_note or "") or None
    supabase.table("company_edit_requests").update({
        "status":      data.status,
        "admin_note":  admin_note,
        "reviewed_by": user["sub"],
        "reviewed_at": "now()",
    }).eq("id", request_id).execute()

    _audit(user["sub"], f"company_edit_{data.status}", "company", req["company_id"],
           {"request_id": request_id, "changes": req["changes"]})
    company = maybe_row(supabase.table("companies").select("name").eq("id", req["company_id"]))
    email_service.send_company_edit_decision(
        _email_of(req["requested_by"]), company["name"] if company else "your company",
        data.status, admin_note,
    )
    return {"message": f"Edit request {data.status}"}
