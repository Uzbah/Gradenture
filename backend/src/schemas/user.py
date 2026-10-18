from typing import Literal
from uuid import UUID
from pydantic import BaseModel, field_validator


class OnboardingSchema(BaseModel):
    full_name:   str
    domain_id:   UUID
    skill_level: Literal["beginner", "intermediate", "advanced"]
    goal:        Literal["first_job", "switch_career", "level_up", "internship"]
    university:  str

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, v: str) -> str:
        v = " ".join(v.split())  # trim + collapse inner whitespace
        if not v:
            raise ValueError("must not be empty")
        if len(v) > 80:
            raise ValueError("must be at most 80 characters")
        return v

    @field_validator("university")
    @classmethod
    def validate_university(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("must be at least 2 characters")
        if len(v) > 100:
            raise ValueError("must be at most 100 characters")
        return v
