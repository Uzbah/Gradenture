from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Request
from pydantic import BaseModel, StringConstraints

from src.dependencies.auth import get_current_user
from src.dependencies.rate_limit import limiter, user_rate_key
from src.schemas.roadmap_schema import ContributionSchema
from src.services import roadmap_service

router = APIRouter(prefix="/roadmaps", tags=["Roadmaps"])

Slug = Annotated[str, Path(pattern=r"^[a-z0-9-]{1,60}$")]


class ProgressSchema(BaseModel):
    node_id: Annotated[str, StringConstraints(min_length=1, max_length=60)]
    status:  Literal["doing", "done"] | None  # keep in sync with roadmap_progress.status CHECK


@router.get("/")
def list_roadmaps(user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return roadmap_service.list_roadmaps(user)


@router.get("/{slug}")
def get_roadmap(slug: Slug, user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return roadmap_service.get_roadmap(user, slug)


@router.put("/{slug}/progress")
@limiter.limit("60/minute", key_func=user_rate_key)
def set_status(
    request: Request,
    slug: Slug,
    body: ProgressSchema,
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    return roadmap_service.set_status(user, slug, body.node_id, body.status)


@router.post("/{slug}/contributions", status_code=201)
@limiter.limit("10/hour", key_func=user_rate_key)
def contribute(
    request: Request,
    slug: Slug,
    body: ContributionSchema,
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    return roadmap_service.contribute(user, slug, body)
