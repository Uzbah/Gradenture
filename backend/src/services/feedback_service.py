from src.config.supabase import supabase
from src.schemas.feedback_schema import FeedbackSchema


def submit(user: dict, data: FeedbackSchema) -> dict:
    supabase.table("feedback").insert({
        "user_id": user["sub"], "kind": data.kind, "message": data.message, "page": data.page,
    }).execute()
    return {"message": "Thanks! Your feedback was sent to the team."}
