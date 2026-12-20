"""Optional starting test after onboarding: a few questions about the student's situation plus a
short knowledge check for their field. It sets their skill level and starting plan. Graded here,
so the correct answers never reach the browser."""
from datetime import datetime, timezone

from src.config.supabase import supabase
from src.dependencies.exceptions import AppError
from src.services.prep_service import _get_user_domain
from src.services.roadmap_service import ROADMAPS, _nodes

DONT_KNOW = "I don't know yet"

# (stored value, label)
SITUATION: list[dict] = [
    {"id": "timeline", "text": "When is your next interview?", "options": [
        ("soon", "Within 2 weeks"), ("months", "In 1 to 3 months"), ("none", "No date yet")]},
    {"id": "experience", "text": "How many real interviews have you done?", "options": [
        ("none", "None yet"), ("few", "1 or 2"), ("many", "3 or more")]},
    {"id": "worry", "text": "What worries you most about interviews?", "options": [
        ("study", "Knowing what to study"), ("technical", "Technical questions"),
        ("explaining", "Explaining my answers"), ("cv", "My CV")]},
]

# Five per field, easy to hard. `answer` = index of the correct option. `node` = a topic on the field's
# main roadmap; `topic` = a prep checklist topic, where no roadmap topic fits.
# shortcut: only the fields below have a check, the rest get SITUATION only; add a field once someone who knows it has reviewed five questions.
KNOWLEDGE: dict[str, list[dict]] = {
    "data-science-ai": [
        {"id": "ds-overfit", "node": "overfitting", "answer": 1,
         "text": "A model scores 99% on its training data and 70% on new data. What is happening?",
         "options": ["Underfitting", "Overfitting", "The model is too simple"]},
        {"id": "ds-sql", "topic": "SQL for Analytics", "answer": 2,
         "text": "Which SQL clause helps you count the orders of each customer?",
         "options": ["ORDER BY", "LIMIT", "GROUP BY"]},
        {"id": "ds-accuracy", "node": "metrics", "answer": 0,
         "text": "Only 1% of payments are fraud, and a model is 99% accurate. Why might it still be useless?",
         "options": ["It may always answer \"not fraud\"", "99% is too low", "It needs more layers"]},
        {"id": "ds-leakage", "node": "data-preprocessing", "answer": 1,
         "text": "You scale the full dataset, then split it into train and test. What is the problem?",
         "options": ["Training gets slower", "Data leakage", "There is no problem"]},
        {"id": "ds-rag", "node": "rag-how-it-works", "answer": 2,
         "text": "A chatbot must answer from company documents that change every week. What do you try first?",
         "options": ["Train a new model", "Raise the temperature", "Retrieval (RAG)"]},
    ],
    "software-engineering": [
        {"id": "se-hashmap", "topic": "Data Structures & Algorithms", "answer": 2,
         "text": "Which is usually the fastest for finding a value by its key?",
         "options": ["Linked list", "Unsorted array", "Hash map"]},
        {"id": "se-404", "topic": "REST APIs & HTTP", "answer": 0,
         "text": "What does a 404 response mean?",
         "options": ["The resource was not found", "The server crashed", "You are not logged in"]},
        {"id": "se-index", "topic": "Databases & SQL", "answer": 1,
         "text": "Searching a million users by email is slow. What do you try first?",
         "options": ["Buy a bigger server", "Add an index on email", "Rewrite it in another language"]},
        {"id": "se-revert", "topic": "Git & Version Control", "answer": 2,
         "text": "You pushed a bad commit to the shared main branch. What is the safest way to undo it?",
         "options": ["Reset and force push", "Delete the branch", "git revert"]},
        {"id": "se-race", "topic": "Databases & SQL", "answer": 0,
         "text": "Two people book the last seat at the same moment, and both succeed. What was missing?",
         "options": ["A transaction or lock", "A faster server", "A loading spinner"]},
    ],
    "quality-assurance": [
        {"id": "qa-boundary", "node": "bva-ep", "answer": 1,
         "text": "A field accepts ages 18 to 60. Which values do you test first?",
         "options": ["25, 30 and 40", "17, 18, 60 and 61", "Only 18"]},
        {"id": "qa-severity", "node": "bug-reports", "answer": 0,
         "text": "The company name is misspelled on the home page. How do you rate the bug?",
         "options": ["Low severity, high priority", "High severity, low priority", "It is not a bug"]},
        {"id": "qa-regression", "node": "test-types", "answer": 2,
         "text": "What do you call checking that a fix did not break other features?",
         "options": ["Load testing", "Unit testing", "Regression testing"]},
        {"id": "qa-flaky", "node": "waits", "answer": 1,
         "text": "A UI test sometimes passes and sometimes fails, with no code change. What do you check first?",
         "options": ["Delete the test", "Timing and waits", "Change the framework"]},
        {"id": "qa-api", "node": "api-assertions", "answer": 2,
         "text": "An API returns status 200, but the body says \"payment failed\". What should your test check?",
         "options": ["The status code only", "The response time only", "The status code and the body"]},
    ],
}


def _field_roadmaps(field: str) -> list[str]:
    return [slug for slug, r in ROADMAPS.items() if r["domain"] == field]  # main roadmap first


def _main_roadmap(field: str) -> str | None:
    """None when the field has no roadmap, or only specialisations (Software Engineering has just DevOps)."""
    return next((slug for slug in _field_roadmaps(field) if not ROADMAPS[slug].get("specialization")), None)


def _situation(field: str) -> list[dict]:
    roles = _field_roadmaps(field)
    if roles == [_main_roadmap(field)] or not roles:  # nothing to choose between
        return SITUATION
    options = [(slug, ROADMAPS[slug]["title"]) for slug in roles] + [(None, "Something else, or not sure yet")]
    return [*SITUATION, {"id": "role", "text": "Which role are you aiming for?", "options": options}]


def questions_for(field: str) -> list[dict]:
    """What the browser gets: text and option labels, never the correct answer."""
    return [
        *({"id": q["id"], "text": q["text"], "options": [label for _, label in q["options"]]} for q in _situation(field)),
        *({"id": q["id"], "text": q["text"], "options": [*q["options"], DONT_KNOW]} for q in KNOWLEDGE.get(field, [])),
    ]


def level_for(correct: int) -> str:
    return "beginner" if correct <= 1 else "intermediate" if correct <= 3 else "advanced"


def grade(field: str, answers: dict[str, int]) -> dict:
    """Pure. Every question must be answered with one of its options ("I don't know yet" is one)."""
    for q in questions_for(field):
        if not 0 <= answers.get(q["id"], -1) < len(q["options"]):
            raise AppError(400, {"error": "Please answer every question, or skip the test."})
    said = {q["id"]: q["options"][answers[q["id"]]][0] for q in _situation(field)}
    main = _main_roadmap(field)
    checks = KNOWLEDGE.get(field, [])
    weak: list[dict] = []
    correct = 0
    for q in checks:
        if answers[q["id"]] == q["answer"]:
            correct += 1
            continue
        if "node" in q:
            title = next(n["title"] for n in _nodes(ROADMAPS[main]) if n["id"] == q["node"])
            topic = {"title": title, "roadmap": main, "node_id": q["node"]}
        else:
            topic = {"title": q["topic"], "roadmap": None, "node_id": None}
        if topic not in weak:  # two questions can share a topic
            weak.append(topic)
    return {
        "timeline": said["timeline"], "experience": said["experience"], "worry": said["worry"],
        "roadmap": said.get("role") or main,  # the one to open by default; None = the field has no main roadmap
        "correct": correct, "total": len(checks),
        "level": level_for(correct) if checks else None, "weak": weak,
    }


def get_questions(user: dict) -> dict:
    return {"data": questions_for(_get_user_domain(user["sub"])[1])}


def submit(user: dict, answers: dict[str, int]) -> dict:
    domain_id, field = _get_user_domain(user["sub"])
    result = {**grade(field, answers), "domain_id": domain_id, "taken_at": datetime.now(timezone.utc).isoformat()}
    changes: dict = {"evaluation": result}
    if result["level"]:  # no knowledge check for this field: keep the level they chose
        changes["skill_level"] = result["level"]
    supabase.table("users").update(changes).eq("id", user["sub"]).execute()
    return {"data": result}
