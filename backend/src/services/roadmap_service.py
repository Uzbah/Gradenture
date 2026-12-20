import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from src.config.supabase import supabase
from src.dependencies.exceptions import AppError
from src.schemas.roadmap_schema import ContributionSchema
from src.services.prep_service import _get_user_domain

# Role roadmaps are reviewed content files (src/roadmaps/<slug>.json), not DB
# rows: every edit goes through a pull request. Only progress is stored.
# shortcut: content changes need a deploy; move to tables when admins edit roadmaps in the app.
log = logging.getLogger(__name__)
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
    # A field's main roadmap comes before its specialisations: clients default to the first "yours".
    return dict(sorted(roadmaps.items(), key=lambda kv: bool(kv[1].get("specialization"))))


ROADMAPS = _load()


def _nodes(r: dict) -> list[dict]:
    return [n for s in r["sections"] for n in s["nodes"]]


CONTRIBUTION_COLUMNS = "id, roadmap, section_id, after_node, title, summary, priority, topics, resource_title, resource_url"


def contribution_node_id(row_id: str) -> str:
    """Stable topic id for an approved contribution; roadmap_progress stores it."""
    return "c-" + row_id.replace("-", "")[:12]


def merge(r: dict, rows: list[dict]) -> dict:
    """The file's content plus approved contributions, each placed in its step right after
    `after_node` (or at the end of the step). Pure: never mutates the loaded file."""
    if not rows:
        return r
    sections = [{**s, "nodes": list(s["nodes"])} for s in r["sections"]]
    by_id = {s["id"]: s for s in sections}
    for c in rows:  # oldest first, so a contribution can anchor on an earlier one
        s = by_id.get(c["section_id"])
        if not s:
            continue  # its step was removed from the file
        node = {"id": contribution_node_id(c["id"]), "title": c["title"], "priority": c["priority"],
                "summary": c["summary"], "community": True}
        if c.get("topics"):
            node["topics"] = c["topics"]
        if c.get("resource_url"):
            node["resources"] = [{"title": c.get("resource_title") or c["resource_url"], "url": c["resource_url"]}]
        ids = [n["id"] for n in s["nodes"]]
        at = ids.index(c["after_node"]) + 1 if c.get("after_node") in ids else len(ids)
        while at < len(ids) and s["nodes"][at].get("community"):
            at += 1  # after earlier contributions on the same anchor: keep submission order
        s["nodes"].insert(at, node)
    return {**r, "sections": sections}


def _approved(slug: str | None = None) -> list[dict]:
    q = supabase.table("roadmap_contributions").select(CONTRIBUTION_COLUMNS).eq("status", "approved")
    if slug:
        q = q.eq("roadmap", slug)
    try:
        return q.order("created_at").execute().data
    except Exception:  # e.g. the migration isn't applied yet: show the reviewed content, don't 500
        log.warning("Could not load approved roadmap contributions", exc_info=True)
        return []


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
    approved = _approved()
    out = []
    for slug, r in ROADMAPS.items():
        r = merge(r, [c for c in approved if c["roadmap"] == slug])
        progress = {p["node_id"]: p["status"] for p in rows if p["roadmap"] == slug}
        nodes = _nodes(r)
        out.append({
            "slug": slug, "title": r["title"], "description": r["description"],
            "node_count": len(nodes),
            "done": sum(1 for n in nodes if progress.get(n["id"]) == "done"),
            "score": score(r, progress),
            "yours": r["domain"] == domain,
            "specialization": bool(r.get("specialization")),
        })
    return {"data": out}


def get_roadmap(user: dict, slug: str) -> dict:
    r = merge(_get(slug), _approved(slug))
    progress = {p["node_id"]: p["status"] for p in _progress(user["sub"], slug)}
    return {"data": {**r, "progress": progress, "score": score(r, progress)}}


def set_status(user: dict, slug: str, node_id: str, status: str | None) -> dict:
    """status None = back to not started (the row is deleted)."""
    r = merge(_get(slug), _approved(slug))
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


def contribute(user: dict, slug: str, data: ContributionSchema) -> dict:
    """A user's proposed topic goes to the admin queue as pending; it shows on the roadmap once approved."""
    r = merge(_get(slug), _approved(slug))
    section = next((s for s in r["sections"] if s["id"] == data.section_id), None)
    if not section:
        raise AppError(400, {"error": "Pick a step of this roadmap"})
    if data.after_node and data.after_node not in {n["id"] for n in section["nodes"]}:
        raise AppError(400, {"error": "That topic is not in the chosen step"})
    supabase.table("roadmap_contributions").insert({
        "roadmap": slug, **data.model_dump(), "submitted_by": user["sub"],
    }).execute()
    return {"message": "Thanks! An admin will review your topic before it appears on the roadmap."}
