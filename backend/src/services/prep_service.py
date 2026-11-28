from src.config.supabase import maybe_row, supabase
from src.dependencies.exceptions import AppError

# ponytail: static topic lists keyed by domain slug; move to an admin-curated
# roadmaps table when admins need to edit content without a deploy
TOPICS: dict[str, list[str]] = {
    "software-engineering": [
        "Data Structures & Algorithms",
        "System Design Basics",
        "Databases & SQL",
        "REST APIs & HTTP",
        "Git & Version Control",
        "Testing & Debugging",
        "OOP & Design Patterns",
        "Behavioural / STAR Method",
    ],
    "data-science-ai": [
        "Statistics & Probability",
        "Python & Pandas",
        "SQL for Analytics",
        "Machine Learning Fundamentals",
        "Model Evaluation & Metrics",
        "Deep Learning Basics",
        "Data Storytelling & Visualization",
        "Behavioural / STAR Method",
    ],
    "finance-banking": [
        "Financial Statements",
        "Valuation Methods",
        "Excel & Financial Modeling",
        "Market & Economic Awareness",
        "Accounting Fundamentals",
        "Risk & Compliance Basics",
        "Behavioural / STAR Method",
    ],
    "marketing-sales": [
        "Marketing Fundamentals & 4Ps",
        "Digital Marketing Channels",
        "Analytics & KPIs",
        "Copywriting & Communication",
        "CRM & Sales Process",
        "Case Study Practice",
        "Behavioural / STAR Method",
    ],
    "product-management": [
        "Product Sense & Design Questions",
        "Metrics & Analytics",
        "Prioritization Frameworks",
        "Technical Fluency Basics",
        "Market & User Research",
        "Case Study Practice",
        "Behavioural / STAR Method",
    ],
    "human-resources": [
        "Recruitment & Selection",
        "Employment Law Basics",
        "Performance Management",
        "Compensation & Benefits",
        "HR Analytics",
        "Conflict Resolution",
        "Behavioural / STAR Method",
    ],
    "accounting": [
        "Journal Entries & Ledgers",
        "Financial Statements",
        "IFRS / GAAP Basics",
        "Taxation Fundamentals",
        "Auditing Basics",
        "Excel Skills",
        "Behavioural / STAR Method",
    ],
    "consulting": [
        "Case Interview Frameworks",
        "Market Sizing / Guesstimates",
        "Profitability Cases",
        "Mental Math & Charts",
        "Structured Communication",
        "Industry Awareness",
        "Behavioural / STAR Method",
    ],
    "ui-ux-design": [
        "UI vs UX Fundamentals",
        "User Research & Problem Discovery",
        "Wireframes, Mockups & Prototypes",
        "Figma (Auto Layout, Components, Libraries)",
        "Design Systems & Consistency",
        "Mobile & Responsive UX",
        "Portfolio & Case Studies",
        "Behavioural / STAR Method",
    ],
    "quality-assurance": [
        "SDLC & STLC",
        "Test Cases & Test Scenarios",
        "Manual & Exploratory Testing",
        "Bug Reporting (Priority vs Severity)",
        "API Testing (Postman)",
        "Test Automation (Cypress, POM)",
        "Performance Testing (JMeter)",
        "Behavioural / STAR Method",
    ],
}


def _get_user_domain(user_id: str) -> tuple[str, str]:
    row = maybe_row(
        # Explicit FK: prep_topic_overrides is a second users<->domains path, so a
        # bare domains(...) embed is ambiguous to PostgREST (PGRST201 -> 500).
        supabase.table("users").select("domain_id, domains!users_domain_id_fkey(slug)").eq("id", user_id)
    )
    if not row or not row.get("domain_id"):
        raise AppError(400, {"error": "Complete onboarding first"})
    return row["domain_id"], row["domains"]["slug"]


MAX_CUSTOM_TOPICS = 25


def effective_topics(defaults: list[str], overrides: list[dict]) -> list[tuple[str, bool]]:
    """A user's roadmap as (topic, is_custom): defaults minus the ones they
    removed, then the ones they added, oldest first."""
    removed = {o["topic"] for o in overrides if o["action"] == "removed"}
    added = sorted((o for o in overrides if o["action"] == "added"), key=lambda o: o["created_at"])
    return [(t, False) for t in defaults if t not in removed] + [(o["topic"], True) for o in added]


def _overrides(user_id: str, domain_id: str) -> list[dict]:
    return (
        supabase.table("prep_topic_overrides")
        .select("topic, action, created_at")
        .eq("user_id", user_id)
        .eq("domain_id", domain_id)
        .execute()
    ).data


def _roadmap(user_id: str) -> tuple[str, list[str], list[dict], list[tuple[str, bool]]]:
    domain_id, slug = _get_user_domain(user_id)
    defaults = TOPICS.get(slug, [])
    overrides = _overrides(user_id, domain_id)
    return domain_id, defaults, overrides, effective_topics(defaults, overrides)


def get_prep(user: dict) -> dict:
    user_id = user["sub"]
    domain_id, _defaults, overrides, topics = _roadmap(user_id)

    rows = (
        supabase.table("prep_progress")
        .select("topic, completed")
        .eq("user_id", user_id)
        .eq("domain_id", domain_id)
        .execute()
    ).data
    done = {r["topic"] for r in rows if r["completed"]}

    topic_list = [{"topic": t, "completed": t in done, "custom": custom} for t, custom in topics]
    completed_count = sum(1 for t in topic_list if t["completed"])
    score = round(100 * completed_count / len(topic_list)) if topic_list else 0

    return {"data": {
        "domain_id": domain_id, "topics": topic_list, "score": score,
        "customized": bool(overrides),
    }}


def toggle_topic(user: dict, topic: str, completed: bool) -> dict:
    user_id = user["sub"]
    domain_id, _defaults, _ov, topics = _roadmap(user_id)
    if topic not in {t for t, _ in topics}:
        raise AppError(400, {"error": "That topic is not on your roadmap"})

    supabase.table("prep_progress").upsert(
        {
            "user_id":   user_id,
            "domain_id": domain_id,
            "topic":     topic,
            "completed": completed,
        },
        on_conflict="user_id,domain_id,topic",
    ).execute()

    return get_prep(user)


def add_topic(user: dict, topic: str) -> dict:
    """Add a topic to the caller's roadmap. Re-adding a removed default restores it."""
    user_id = user["sub"]
    domain_id, defaults, _ov, topics = _roadmap(user_id)
    if any(t.lower() == topic.lower() for t, _ in topics):
        raise AppError(409, {"error": "That topic is already on your roadmap"})

    default = next((d for d in defaults if d.lower() == topic.lower()), None)
    overrides = supabase.table("prep_topic_overrides")
    if default:
        overrides.delete().eq("user_id", user_id).eq("domain_id", domain_id).eq("topic", default).execute()
    else:
        if sum(1 for _, custom in topics if custom) >= MAX_CUSTOM_TOPICS:
            raise AppError(400, {"error": f"You can add up to {MAX_CUSTOM_TOPICS} topics of your own"})
        overrides.insert({
            "user_id": user_id, "domain_id": domain_id, "topic": topic, "action": "added",
        }).execute()

    return get_prep(user)


def remove_topic(user: dict, topic: str) -> dict:
    """Remove a topic from the caller's roadmap (their own or a default) and its progress."""
    user_id = user["sub"]
    domain_id, _defaults, _ov, topics = _roadmap(user_id)
    is_custom = next((custom for t, custom in topics if t == topic), None)
    if is_custom is None:
        raise AppError(404, {"error": "That topic is not on your roadmap"})

    overrides = supabase.table("prep_topic_overrides")
    if is_custom:  # their own topic: forget it entirely
        overrides.delete().eq("user_id", user_id).eq("domain_id", domain_id).eq("topic", topic).execute()
    else:          # a default: remember that they removed it
        overrides.upsert(
            {"user_id": user_id, "domain_id": domain_id, "topic": topic, "action": "removed"},
            on_conflict="user_id,domain_id,topic",
        ).execute()
    supabase.table("prep_progress").delete() \
        .eq("user_id", user_id).eq("domain_id", domain_id).eq("topic", topic).execute()

    return get_prep(user)


def reset_topics(user: dict) -> dict:
    """Back to the default roadmap: drop all edits, and progress on the caller's own topics."""
    user_id = user["sub"]
    domain_id, _defaults, _ov, topics = _roadmap(user_id)
    supabase.table("prep_topic_overrides").delete() \
        .eq("user_id", user_id).eq("domain_id", domain_id).execute()
    custom = [t for t, is_custom in topics if is_custom]
    if custom:
        supabase.table("prep_progress").delete() \
            .eq("user_id", user_id).eq("domain_id", domain_id).in_("topic", custom).execute()
    return get_prep(user)


def list_bank_questions(
    page: int = 1,
    limit: int = 20,
    domain_id: str | None = None,
    company_id: str | None = None,
    role_title: str | None = None,
    q: str | None = None,
    question_type: str | None = None,
    difficulty: str | None = None,
) -> dict:
    """Curated question_bank — separate from community interview_questions."""
    page = max(1, page)
    limit = min(50, max(1, limit))
    offset = (page - 1) * limit

    query = supabase.table("question_bank").select(
        "id, domain_id, company_id, role_title, question_text, question_type, difficulty",
        count="exact",
    )
    for field, val in (
        ("domain_id", domain_id),
        ("company_id", company_id),
        ("role_title", role_title),
        ("question_type", question_type),
        ("difficulty", difficulty),
    ):
        if val:
            query = query.eq(field, val)

    query = query.order("role_title").order("question_text").range(offset, offset + limit - 1)
    # text_search returns a builder with no .order/.range, so it must come last
    if q:
        query = query.text_search("search", q, options={"type": "web_search", "config": "english"})

    result = query.execute()
    return {"data": result.data, "count": result.count}
