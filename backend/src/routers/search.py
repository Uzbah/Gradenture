from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from src.dependencies.auth import get_current_user
from src.dependencies.rate_limit import limiter, user_rate_key
from src.services import search_service

router = APIRouter(prefix="/search", tags=["Search"])


# Plain def: the query embedding is a blocking Gemini call.
@router.get("/")
@limiter.limit("30/minute", key_func=user_rate_key)
def search(
    request: Request,
    # Hard cap on the raw param only; the 2–200 rule is checked after strip() in the service.
    q: Annotated[str, Query(max_length=1000)],
    user: Annotated[dict, Depends(get_current_user)],
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> dict:
    return search_service.search(q, limit)
