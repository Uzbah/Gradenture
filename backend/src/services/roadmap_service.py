import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from src.config.supabase import supabase
from src.dependencies.exceptions import AppError
from src.services.prep_service import _get_user_domain

# Role roadmaps are reviewed content files (src/roadmaps/<slug>.json), not DB
# rows: every edit goes through a pull request. Only progress is stored.
# shortcut: content changes need a deploy; move to tables when admins edit roadmaps in the app.
ROADMAP_DIR = Path(__file__).resolve().parent.parent / "roadmaps"
PRIORITIES = ("must", "good", "optional")
WEIGHT = {"must": 3, "good": 2, "optional": 1}  # the score rewards must-know topics most


def validate_roadmap(r: dict, slug: str) -> None:
    """Raise ValueError on a malformed content file, so a bad edit fails at startup, not mid-request."""
    def need(ok: bool, msg: str) -> None:
        if not ok:
            raise ValueError(f"roadmap {slug}: {msg}")

    need(r.get("slug") == slug, "slug must match the file name")
    for key in ("title", "domain", "description", "reviewed"):
        need(isinstance(r.get(key), str) and r[key], f"missing {key}")
    seen: set[str] = set()
    for section in r.get("sections") or need(False, "no sections"):
        need(bool(section.get("id") and section.get("title") and section.get("nodes")), "section needs id, title, nodes")
        for n in section["nodes"]:
            nid = n.get("id", "")
            need(bool(nid) and len(nid) <= 60 and nid not in seen, f"node id {nid!r} missing, too long or repeated")
            seen.add(nid)
            need(bool(n.get("title") and n.get("summary")), f"node {nid} needs title and summary")
            need(n.get("priority") in PRIORITIES, f"node {nid} priority must be one of {PRIORITIES}")
            for res in n.get("resources", []):
                need(urlparse(res.get("url", "")).scheme == "https" and bool(res.get("title")),
                     f"node {nid} resources need a title and an https url")


def _load() -> dict[str, dict]:
    roadmaps = {}
    for f in sorted(ROADMAP_DIR.glob("*.json")):
        r = json.loads(f.read_text(encoding="utf-8"))
        validate_roadmap(r, f.stem)
        roadmaps[f.stem] = r
    return roadmaps


ROADMAPS = _load()


def _nodes(r: dict) -> list[dict]:
    return [n for s in r["sections"] for n in s["nodes"]]


def score(r: dict, progress: dict[str, str]) -> int:
    """Weighted % of the roadmap marked done. Progress for nodes no longer in the file is ignored."""
    nodes = _nodes(r)
    total = sum(WEIGHT[n["priority"]] for n in nodes)
    done = sum(WEIGHT[n["priority"]] for n in nodes if progress.get(n["id"]) == "done")
    return round(100 * done / total) if total else 0


def _get(slug: str) -> dict:
    r = ROADMAPS.get(slug)
    if not r:
        raise AppError(404, {"error": "Roadmap not found"})
    return r


def _progress(user_id: str, slug: str | None = None) -> list[dict]:
    q = supabase.table("roadmap_progress").select("roadmap, node_id, status").eq("user_id", user_id)
    if slug:
        q = q.eq("roadmap", slug)
    return q.execute().data


def list_roadmaps(user: dict) -> dict:
    try:
        domain = _get_user_domain(user["sub"])[1]
    except AppError:  # not onboarded yet: nothing is "yours"
        domain = None
    rows = _progress(user["sub"])
    out = []
    for slug, r in ROADMAPS.items():
        progress = {p["node_id"]: p["status"] for p in rows if p["roadmap"] == slug}
        nodes = _nodes(r)
        out.append({
            "slug": slug, "title": r["title"], "description": r["description"],
            "node_count": len(nodes),
            "done": sum(1 for n in nodes if progress.get(n["id"]) == "done"),
            "score": score(r, progress),
            "yours": r["domain"] == domain,
        })
    return {"data": out}


def get_roadmap(user: dict, slug: str) -> dict:
    r = _get(slug)
    progress = {p["node_id"]: p["status"] for p in _progress(user["sub"], slug)}
    return {"data": {**r, "progress": progress, "score": score(r, progress)}}


def set_status(user: dict, slug: str, node_id: str, status: str | None) -> dict:
    """status None = back to not started (the row is deleted)."""
    r = _get(slug)
    if node_id not in {n["id"] for n in _nodes(r)}:
        raise AppError(400, {"error": "That topic is not on this roadmap"})
    table = supabase.table("roadmap_progress")
    if status is None:
        table.delete().eq("user_id", user["sub"]).eq("roadmap", slug).eq("node_id", node_id).execute()
    else:
        table.upsert({
            "user_id": user["sub"], "roadmap": slug, "node_id": node_id, "status": status,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }, on_conflict="user_id,roadmap,node_id").execute()
    progress = {p["node_id"]: p["status"] for p in _progress(user["sub"], slug)}
    return {"data": {"progress": progress, "score": score(r, progress)}}
