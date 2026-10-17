from src.config.supabase import maybe_row, supabase
from src.dependencies.exceptions import AppError
from src.schemas.sandbox_schema import SceneSchema

# Shown with every problem. Derived from difficulty, so it is not stored.
EXPERIENCE = {
    "easy":   "Intern / fresh graduate (0–1 yr)",
    "medium": "Junior–mid engineer (1–3 yrs)",
    "hard":   "Senior engineer (3–6 yrs)",
    "expert": "Staff engineer / architect (6+ yrs)",
}

PROBLEM_COLUMNS = "id, title, difficulty, scenario, functional, non_functional, constraints, hints"


def _with_experience(problem: dict) -> dict:
    return {**problem, "experience": EXPERIENCE[problem["difficulty"]]}


def get_problem(user: dict, problem_id: str) -> dict:
    problem = maybe_row(
        supabase.table("design_problems").select(PROBLEM_COLUMNS).eq("id", problem_id)
    )
    if not problem:
        raise AppError(404, {"error": "Problem not found"})
    attempt = maybe_row(
        supabase.table("design_attempts")
        .select("scene, updated_at")
        .eq("user_id", user["sub"])
        .eq("problem_id", problem_id)
    )
    return {"data": {**_with_experience(problem), "attempt": attempt}}


def list_problems(user: dict) -> dict:
    """Every problem (title + level), easiest first, with the caller's last edit time.

    ponytail: unpaginated — the bank is tens of rows. Page it past a few hundred.
    """
    problems = supabase.table("design_problems").select("id, title, difficulty").execute().data
    edited = {
        r["problem_id"]: r["updated_at"]
        for r in supabase.table("design_attempts")
        .select("problem_id, updated_at").eq("user_id", user["sub"]).execute().data
    }
    levels = list(EXPERIENCE)
    problems.sort(key=lambda p: (levels.index(p["difficulty"]), p["title"]))
    return {"data": [{**_with_experience(p), "updated_at": edited.get(p["id"])} for p in problems]}


def save_attempt(user: dict, problem_id: str, scene: SceneSchema) -> dict:
    if not maybe_row(supabase.table("design_problems").select("id").eq("id", problem_id)):
        raise AppError(404, {"error": "Problem not found"})
    result = supabase.table("design_attempts").upsert(
        {"user_id": user["sub"], "problem_id": problem_id, "scene": scene.model_dump()},
        on_conflict="user_id,problem_id",
    ).execute()
    return {"data": {"updated_at": result.data[0]["updated_at"]}}

