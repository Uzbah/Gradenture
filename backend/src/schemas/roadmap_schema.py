from typing import Literal, Optional

from pydantic import BaseModel, field_validator

from src.utils.sanitize import clean_text


def _clean(v: str, lo: int, hi: int, one_line: bool = True) -> str:
    v = " ".join(clean_text(v).split()) if one_line else clean_text(v).strip()
    if not lo <= len(v) <= hi:
        raise ValueError(f"must be {lo}–{hi} characters")
    return v


class ContributionSchema(BaseModel):
    """A user's proposed roadmap topic. Limits mirror the roadmap_contributions CHECKs."""
    section_id:     str
    after_node:     Optional[str] = None  # existing topic it goes right after; None = end of the step
    title:          str
    summary:        str
    priority:       Literal["must", "good", "optional"] = "good"
    topics:         list[str] = []
    resource_title: Optional[str] = None
    resource_url:   Optional[str] = None

    @field_validator("section_id", "after_node")
    @classmethod
    def short_id(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not 1 <= len(v) <= 60:
            raise ValueError("must be 1–60 characters")
        return v

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        return _clean(v, 3, 80)

    @field_validator("summary")
    @classmethod
    def clean_summary(cls, v: str) -> str:
        return _clean(v, 30, 1500, one_line=False)

    @field_validator("topics")
    @classmethod
    def clean_topics(cls, v: list[str]) -> list[str]:
        v = [t for t in (" ".join(clean_text(t).split()) for t in v) if t]
        if len(v) > 8 or any(len(t) > 60 for t in v):
            raise ValueError("at most 8 subtopics of up to 60 characters")
        return v

    @field_validator("resource_title")
    @classmethod
    def clean_resource_title(cls, v: Optional[str]) -> Optional[str]:
        v = " ".join(clean_text(v or "").split())[:120]
        return v or None

    @field_validator("resource_url")
    @classmethod
    def https_only(cls, v: Optional[str]) -> Optional[str]:
        v = (v or "").strip()
        if not v:
            return None
        # Rendered as <a href>; roadmap resources are https only (same rule as the content files).
        if not v.startswith("https://") or " " in v or len(v) > 500 or len(v) < 12:
            raise ValueError("must be an https:// link")
        return v
