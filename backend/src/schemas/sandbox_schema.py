import json
from typing import Literal

from pydantic import BaseModel, Field, model_validator

# Matches the design_problems.difficulty CHECK constraint.
Difficulty = Literal["easy", "medium", "hard", "expert"]

MAX_SCENE_BYTES = 1_000_000


class SceneSchema(BaseModel):
    """An Excalidraw scene: only its elements are stored (no images/files)."""
    elements: list[dict] = Field(max_length=5000)

    @model_validator(mode="after")
    def not_too_big(self) -> "SceneSchema":
        # ponytail: checked after parsing, so a huge body is still read once.
        # Cap request size at the reverse proxy (client_max_body_size) if that matters.
        if len(json.dumps(self.elements, separators=(",", ":"))) > MAX_SCENE_BYTES:
            raise ValueError("drawing is too large (max 1 MB)")
        return self
