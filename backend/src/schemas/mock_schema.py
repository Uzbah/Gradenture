from typing import Annotated, Optional

from pydantic import BaseModel, StringConstraints, model_validator

from src.schemas.common import UUIDStr
from src.utils.sanitize import clean_text

MAX_ANSWER = 4000  # matches the mock_turns.answer CHECK


class StartSchema(BaseModel):
    """Start a mock interview for a role roadmap, optionally at one company."""
    roadmap:    Annotated[str, StringConstraints(pattern=r"^[a-z0-9-]{1,60}$")]
    company_id: Optional[UUIDStr] = None


class AnswerSchema(BaseModel):
    """The answer to the current question; skipped = "I don't know" (answer may be empty)."""
    answer:  str = ""
    skipped: bool = False

    @model_validator(mode="after")
    def check(self) -> "AnswerSchema":
        self.answer = clean_text(self.answer).strip()
        if len(self.answer) > MAX_ANSWER:
            raise ValueError(f"answer must be at most {MAX_ANSWER} characters")
        if not self.skipped and len(self.answer) < 2:
            raise ValueError("write an answer, or choose I don't know")
        return self
