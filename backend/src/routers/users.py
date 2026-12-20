from typing import Annotated

from fastapi import APIRouter, Depends, Request

from src.dependencies.auth import get_current_user
from src.dependencies.rate_limit import limiter, user_rate_key
from src.schemas.evaluation_schema import EvaluationSchema
from src.schemas.user import OnboardingSchema
from src.services import activity_service, evaluation_service, users_service

router = APIRouter(tags=["Users"])


@router.get("/users/me")
def get_me(user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return users_service.get_me(user)


@router.get("/users/me/submissions")
def get_my_submissions(user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return users_service.get_my_submissions(user)


@router.get("/users/me/streak")
def get_streak(user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return activity_service.get_streak(user)


@router.post("/users/me/tour-seen")
@limiter.limit("10/minute", key_func=user_rate_key)
def mark_tour_seen(request: Request, user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return users_service.mark_tour_seen(user)


@router.get("/users/me/evaluation")
def get_evaluation(user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return evaluation_service.get_questions(user)


@router.post("/users/me/evaluation")
@limiter.limit("10/minute", key_func=user_rate_key)
def submit_evaluation(request: Request, body: EvaluationSchema, user: Annotated[dict, Depends(get_current_user)]) -> dict:
    return evaluation_service.submit(user, body.answers)


@router.get("/domains", tags=["Domains"])
def get_domains() -> dict:
    return users_service.get_domains()


@router.patch("/users/onboarding")
def complete_onboarding(
    body: OnboardingSchema,
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    return users_service.complete_onboarding(user, body)
