"""Daily activity (any signed-in write) and the dashboard streak."""
import logging
from datetime import date, datetime, timedelta, timezone

from src.config.supabase import supabase

log = logging.getLogger(__name__)

# shortcut: days are counted in Pakistan time (UTC+5, no daylight saving) for everyone;
# store a per-user timezone if users far from South Asia see their day roll over oddly.
PKT = timezone(timedelta(hours=5))
HISTORY_DAYS = 400  # covers "best streak" over the last year

# Writes that aren't the user practising: session upkeep, the tour, and onboarding
# (its users row doesn't exist yet when the dependency runs, so the insert would fail).
NOT_ACTIVITY = ("/api/v1/auth/", "/api/v1/users/me/tour-seen", "/api/v1/users/onboarding")

# user id -> last day this process recorded, so each user costs one DB write per day.
_recorded: dict[str, date] = {}


def today() -> date:
    return datetime.now(PKT).date()


def record(user_id: str, method: str, path: str) -> None:
    """Mark today active for a signed-in write. Never raises: a streak must not fail a request."""
    if method in ("GET", "HEAD", "OPTIONS") or path.startswith(NOT_ACTIVITY):
        return
    day = today()
    if _recorded.get(user_id) == day:
        return
    _recorded[user_id] = day  # set first: a failing DB costs one attempt per user per day, not one per request
    try:
        supabase.table("user_activity").upsert(
            {"user_id": user_id, "day": day.isoformat()}, on_conflict="user_id,day", ignore_duplicates=True,
        ).execute()
    except Exception as exc:
        log.warning("Could not record daily activity: %s", exc)


def streak(days: set[date], on: date) -> dict:
    """current = consecutive active days up to today (yesterday counts while today is still open);
    week = Monday..Sunday of this week, active or not."""
    d = on if on in days else on - timedelta(days=1)
    current = 0
    while d in days:
        current += 1
        d -= timedelta(days=1)
    best = run = 0
    prev = None
    for d in sorted(days):
        run = run + 1 if prev and d - prev == timedelta(days=1) else 1
        best, prev = max(best, run), d
    monday = on - timedelta(days=on.weekday())
    return {
        "current": current,
        "best": best,
        "active_today": on in days,
        "week": [monday + timedelta(days=i) in days for i in range(7)],
        "today_index": on.weekday(),
    }


def get_streak(user: dict) -> dict:
    now = today()
    rows = (
        supabase.table("user_activity").select("day")
        .eq("user_id", user["sub"])
        .gte("day", (now - timedelta(days=HISTORY_DAYS)).isoformat())
        .execute()
    ).data
    return {"data": streak({date.fromisoformat(r["day"]) for r in rows}, now)}
