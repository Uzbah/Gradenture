from typing import Literal, Optional

from pydantic import BaseModel, field_validator

from src.utils.sanitize import clean_text


class FeedbackSchema(BaseModel):
    kind:    Literal["suggestion", "bug"]  # keep in sync with feedback.kind CHECK
    message: str
    page:    Optional[str] = None  # in-app path the user was on, e.g. /roadmaps/quality-assurance

    @field_validator("message")
    @classmethod
    def clean_message(cls, v: str) -> str:
        v = clean_text(v).strip()
        if len(v) < 10:
            raise ValueError("must be at least 10 characters")
        if len(v) > 2000:
            raise ValueError("must be at most 2000 characters")
        return v

    @field_validator("page")
    @classmethod
    def clean_page(cls, v: Optional[str]) -> Optional[str]:
        # Shown to admins as plain text, never as a link; just keep it short and clean.
        if v is None:
            return None
        v = clean_text(v).strip()[:300]
        return v or None


class FeedbackActionSchema(BaseModel):
    status: Literal["open", "resolved"]
