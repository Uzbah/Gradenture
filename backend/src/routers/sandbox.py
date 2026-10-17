from typing import Annotated

from fastapi import APIRouter, Depends, Request

from src.dependencies.auth import get_current_user
from src.dependencies.rate_limit import limiter, user_rate_key
from src.schemas.common import UUIDStr
from src.schemas.sandbox_schema import SceneSchema
from src.services import sandbox_service

router = APIRouter(prefix="/sandbox", tags=["Sandbox"])


@router.get("/problems")
def list_problems(user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return sandbox_service.list_problems(user)


@router.get("/problems/{problem_id}")
def get_problem(
    problem_id: UUIDStr,
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    return sandbox_service.get_problem(user, problem_id)


# Autosave: the client debounces to one save per ~2.5 s of idle drawing.
@router.put("/attempts/{problem_id}")
@limiter.limit("30/minute", key_func=user_rate_key)
def save_attempt(
    request: Request,
    problem_id: UUIDStr,
    body: SceneSchema,
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    return sandbox_service.save_attempt(user, problem_id, body)
