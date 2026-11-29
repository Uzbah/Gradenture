from typing import Annotated

from fastapi import APIRouter, Depends, Request

from src.dependencies.auth import get_current_user
from src.dependencies.rate_limit import limiter, user_rate_key
from src.schemas.feedback_schema import FeedbackSchema
from src.services import feedback_service

router = APIRouter(prefix="/feedback", tags=["Feedback"])


@router.post("/", status_code=201)
@limiter.limit("10/hour", key_func=user_rate_key)
def submit_feedback(
    request: Request,
    body: FeedbackSchema,
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    return feedback_service.submit(user, body)
