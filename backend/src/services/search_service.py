"""Hybrid question search (docs/search-prd.md): keyword + meaning, fused in SQL.

The ranking lives in the search_questions() Postgres function; this module
only embeds the query. A None embedding (no key, Gemini down, quota spent)
makes the SQL fall back to keyword-only, so search never errors on Gemini.
"""
import logging

from src.config.supabase import supabase
from src.dependencies.exceptions import AppError
from src.services import embedding_service

logger = logging.getLogger(__name__)

# Repeat queries ("tell me about yourself") cost no Gemini quota — the free
# tier allows 100 embeddings/min for the whole app. Only successes are cached,
# so a query that hit an outage is retried next time.
_QUERY_CACHE: dict[str, str] = {}
_CACHE_MAX = 1000
MAX_QUERY = 200  # checked after stripping, so padding doesn't count


def _query_vector(q: str) -> str | None:
    key = q.lower()
    if key in _QUERY_CACHE:
        return _QUERY_CACHE[key]
    vec = embedding_service.embed([q], "RETRIEVAL_QUERY")
    if not vec:
        return None
    if len(_QUERY_CACHE) >= _CACHE_MAX:
        _QUERY_CACHE.clear()  # ponytail: crude eviction; LRU if hit rate matters
    _QUERY_CACHE[key] = vec[0]
    return vec[0]


def search(q: str, limit: int = 20) -> dict:
    q = q.strip()
    if len(q) < 2:
        raise AppError(400, {"error": "Search needs at least 2 characters"})
    if len(q) > MAX_QUERY:
        raise AppError(400, {"error": f"Search is limited to {MAX_QUERY} characters"})
    rows = supabase.rpc(
        "search_questions", {"q": q, "q_embedding": _query_vector(q), "match_count": limit}
    ).execute().data
    if not rows:
        # Read these to decide on pg_trgm / the 0.67 floor / missing content.
        logger.info("search: no results for %r", q)
    return {"data": rows}
