from typing import Annotated, Literal

from fastapi import APIRouter, Depends

from src.dependencies.auth import require_admin, require_super_admin
from src.schemas.admin_schema import FlagActionSchema, IssueActionSchema, ModerateSchema, UpdateRoleSchema
from src.schemas.company_schema import (
    CompanyAdminCreateSchema,
    CompanyEditDecisionSchema,
    CompanyManagerGrantSchema,
    CompanyMergeSchema,
    CompanyUpdateSchema,
)
from src.schemas.common import UUIDStr
from src.schemas.feedback_schema import FeedbackActionSchema
from src.services import admin_service

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/queue")
def get_queue(_user: Annotated[dict, Depends(require_admin)]) -> dict:
    return admin_service.get_queue()


@router.patch("/questions/{question_id}")
def moderate_question(
    question_id: UUIDStr,
    body: ModerateSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.moderate_question(user, question_id, body)



@router.get("/questions/{question_id}/similar")
def similar_questions(
    question_id: UUIDStr,
    _user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.similar_questions(question_id)

@router.patch("/reviews/{review_id}")
def moderate_review(
    review_id: UUIDStr,
    body: ModerateSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.moderate_review(user, review_id, body)


@router.patch("/contributions/{contribution_id}")
def moderate_contribution(
    contribution_id: UUIDStr,
    body: ModerateSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.moderate_contribution(user, contribution_id, body)


@router.get("/companies")
def list_companies(
    _user: Annotated[dict, Depends(require_admin)],
    page: int = 1,
    limit: int = 20,
    q: str | None = None,
    status: str | None = None,
) -> dict:
    return admin_service.list_companies(page, limit, q, status)


@router.post("/companies", status_code=201)
def create_company(
    body: CompanyAdminCreateSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.create_company(user, body)


@router.patch("/companies/{company_id}")
def moderate_company(
    company_id: UUIDStr,
    user: Annotated[dict, Depends(require_admin)],
    body: CompanyUpdateSchema | None = None,
) -> dict:
    return admin_service.moderate_company(user, company_id, body)


@router.post("/companies/{company_id}/merge")
def merge_companies(
    company_id: UUIDStr,
    body: CompanyMergeSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.merge_companies(user, company_id, body)


@router.get("/flags")
def list_flags(_user: Annotated[dict, Depends(require_admin)]) -> dict:
    return admin_service.list_flags()


@router.patch("/flags/{flag_id}")
def resolve_flag(
    flag_id: UUIDStr,
    body: FlagActionSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.resolve_flag(user, flag_id, body)


@router.get("/feedback")
def list_feedback(
    _user: Annotated[dict, Depends(require_admin)],
    status: Literal["open", "resolved"] = "open",
) -> dict:
    return admin_service.list_feedback(status)


@router.patch("/feedback/{feedback_id}")
def set_feedback_status(
    feedback_id: UUIDStr,
    body: FeedbackActionSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.set_feedback_status(user, feedback_id, body)


@router.get("/issues")
def list_issues(
    _user: Annotated[dict, Depends(require_admin)],
    status: Literal["open", "resolved"] = "open",
) -> dict:
    return admin_service.list_issues(status)


@router.patch("/issues/{issue_id}")
def set_issue_status(
    issue_id: UUIDStr,
    body: IssueActionSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.set_issue_status(user, issue_id, body)


@router.get("/health")
def platform_health(_user: Annotated[dict, Depends(require_admin)]) -> dict:
    return admin_service.platform_health()


@router.get("/users")
def list_users(
    _user: Annotated[dict, Depends(require_admin)],
    page: int = 1,
    limit: int = 20,
) -> dict:
    return admin_service.list_users(page, limit)


@router.patch("/users/{user_id}/role")
def update_user_role(
    user_id: UUIDStr,
    body: UpdateRoleSchema,
    user: Annotated[dict, Depends(require_super_admin)],
) -> dict:
    return admin_service.update_user_role(user, user_id, body)


@router.patch("/users/{user_id}/warn")
def warn_user(
    user_id: UUIDStr,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.warn_user(user, user_id)


@router.patch("/users/{user_id}/suspend")
def suspend_user(
    user_id: UUIDStr,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.suspend_user(user, user_id)


@router.patch("/users/{user_id}/unsuspend")
def unsuspend_user(
    user_id: UUIDStr,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.unsuspend_user(user, user_id)


@router.get("/companies/{company_id}/managers")
def list_managers(
    company_id: UUIDStr,
    _user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.list_managers(company_id)


@router.post("/companies/{company_id}/managers", status_code=201)
def grant_manager(
    company_id: UUIDStr,
    body: CompanyManagerGrantSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.grant_manager(user, company_id, body)


@router.delete("/companies/{company_id}/managers/{user_id}")
def revoke_manager(
    company_id: UUIDStr,
    user_id: UUIDStr,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.revoke_manager(user, company_id, user_id)


@router.get("/company-edits")
def list_company_edits(_user: Annotated[dict, Depends(require_admin)]) -> dict:
    return admin_service.list_company_edits()


@router.patch("/company-edits/{request_id}")
def decide_company_edit(
    request_id: UUIDStr,
    body: CompanyEditDecisionSchema,
    user: Annotated[dict, Depends(require_admin)],
) -> dict:
    return admin_service.decide_company_edit(user, request_id, body)
