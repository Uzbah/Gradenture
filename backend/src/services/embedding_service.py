"""Gemini text embeddings for question search (docs/search-prd.md).

embed() never raises: search falls back to keyword-only and writes store a
NULL embedding (backfilled later by scripts/embed_questions.py) whenever the
key is missing, Gemini is down, or the free tier's quota is spent — 100
embedded texts per minute per project, shared by the whole app.
"""
import logging
import os
from typing import Literal

from google import genai
from google.genai import types

logger = logging.getLogger(__name__)

EMBED_DIM = 768  # must match vector(768) in 20261121000001_question_search.sql
# Model ids churn (gemini-2.0-flash was shut down), so it is overridable without a deploy.
# Changing it means re-embedding everything: scripts/embed_questions.py --commit --all
DEFAULT_EMBED_MODEL = "gemini-embedding-001"

_client: genai.Client | None = None


def _get_client() -> genai.Client | None:
    global _client
    if _client is None:
        key = os.environ.get("GEMINI_API_KEY", "").strip()
        if not key:
            return None
        # 5 s: a hung API must not stall a search request.
        _client = genai.Client(api_key=key, http_options=types.HttpOptions(timeout=5000))
    return _client


def embed(
    texts: list[str], task: Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"]
) -> list[str] | None:
    """pgvector literals ("[0.1,...]"), one per text in order; None on any failure.

    Keep each call to 100 texts or fewer.
    """
    client = _get_client()
    if client is None:
        logger.warning("embedding skipped: GEMINI_API_KEY not set")
        return None
    try:
        res = client.models.embed_content(
            model=os.environ.get("GEMINI_EMBED_MODEL", DEFAULT_EMBED_MODEL),
            contents=texts,
            config=types.EmbedContentConfig(task_type=task, output_dimensionality=EMBED_DIM),
        )
        vectors = [e.values for e in res.embeddings]
    except Exception as e:  # noqa: BLE001  never fail the caller; it degrades instead
        logger.warning("embedding failed: %s: %s", type(e).__name__, str(e)[:200])
        return None
    if len(vectors) != len(texts) or any(len(v) != EMBED_DIM for v in vectors):
        logger.warning("embedding returned %d vectors for %d texts (or wrong dim)", len(vectors), len(texts))
        return None
    return ["[" + ",".join(map(str, v)) + "]" for v in vectors]
