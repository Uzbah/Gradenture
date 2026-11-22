from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, field_validator

from src.dependencies.auth import get_current_user
from src.dependencies.rate_limit import limiter, user_rate_key
from src.schemas.common import UUIDStr
from src.services import prep_service
from src.utils.sanitize import clean_text

router = APIRouter(prefix="/prep", tags=["Prep"])


class ToggleSchema(BaseModel):
    topic:     str
    completed: bool


class TopicSchema(BaseModel):
    topic: str

    @field_validator("topic")
    @classmethod
    def clean(cls, v: str) -> str:
        v = " ".join(clean_text(v).split())  # strip control chars, then trim + collapse spaces
        if not v:
            raise ValueError("must not be empty")
        if len(v) > 80:
            raise ValueError("must be at most 80 characters")
        return v


@router.get("/")
def get_prep(user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return prep_service.get_prep(user)


@router.patch("/")
def toggle_topic(
    body: ToggleSchema,
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    return prep_service.toggle_topic(user, body.topic, body.completed)


@router.post("/topics")
@limiter.limit("30/minute", key_func=user_rate_key)
def add_topic(
    request: Request,
    body: TopicSchema,
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    return prep_service.add_topic(user, body.topic)


@router.delete("/topics")
@limiter.limit("30/minute", key_func=user_rate_key)
def remove_topic(
    request: Request,
    user: Annotated[dict, Depends(get_current_user)],
    topic: Annotated[str, Query(min_length=1, max_length=80)],
) -> dict:
    return prep_service.remove_topic(user, topic)


@router.post("/topics/reset")
@limiter.limit("10/minute", key_func=user_rate_key)
def reset_topics(request: Request, user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return prep_service.reset_topics(user)


@router.get("/questions")
def list_bank_questions(
    page: int = 1,
    limit: int = 20,
    domain_id: UUIDStr | None = None,
    company_id: UUIDStr | None = None,
    role_title: str | None = None,
    q: str | None = None,
    question_type: str | None = None,
    difficulty: str | None = None,
) -> dict:
    return prep_service.list_bank_questions(
        page, limit, domain_id, company_id, role_title, q, question_type, difficulty
    )
