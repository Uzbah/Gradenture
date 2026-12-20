from pydantic import BaseModel, Field


class EvaluationSchema(BaseModel):
    """question id -> index of the chosen option; checked against the user's question set in the service."""
    answers: dict[str, int] = Field(max_length=20)
