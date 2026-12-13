from typing import Annotated

from fastapi import APIRouter, Depends, Request

from src.dependencies.auth import get_current_user
from src.dependencies.rate_limit import limiter, user_rate_key
from src.schemas.common import UUIDStr
from src.schemas.mock_schema import AnswerSchema, StartSchema
from src.services import mock_service

router = APIRouter(prefix="/mock", tags=["Mock interviews"])

# Plain `def` routes: Gemini calls are synchronous, so they run in the threadpool.


@router.get("/")
def overview(user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return mock_service.overview(user)


@router.post("/sessions", status_code=201)
@limiter.limit("10/hour", key_func=user_rate_key)
def start(request: Request, body: StartSchema, user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return mock_service.start(user, body.roadmap, body.company_id)


@router.get("/sessions/{session_id}")
def get_session(session_id: UUIDStr, user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return mock_service.get_session(user, session_id)


@router.post("/sessions/{session_id}/answer")
@limiter.limit("20/minute", key_func=user_rate_key)
def answer(request: Request, session_id: UUIDStr, body: AnswerSchema,
           user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return mock_service.answer(user, session_id, body.answer, body.skipped)
