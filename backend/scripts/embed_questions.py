"""Fill in search embeddings for question_bank and interview_questions.

    python scripts/embed_questions.py                  # dry run: rows missing embeddings, per table
    python scripts/embed_questions.py --commit         # embed them
    python scripts/embed_questions.py --commit --all   # re-embed everything (after changing GEMINI_EMBED_MODEL)

Rows get a NULL embedding when Gemini was unavailable at write time; this
catches them up. Every status is embedded (pending rows feed the admin
duplicate check). Re-running is safe: missing-only mode just resumes.

Throttled to 90 texts per minute: the Gemini free tier allows 100 embedded
texts per minute per project, shared with live searches.
"""
import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dotenv import load_dotenv  # noqa: E402

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
from src.config.supabase import supabase  # noqa: E402
from src.services.embedding_service import embed  # noqa: E402

TABLES = ("question_bank", "interview_questions")
CHUNK, PAUSE = 90, 60


def missing_counts() -> dict[str, int]:
    return {t: supabase.table(t).select("id", count="exact").is_("embedding", "null").limit(1).execute().count
            for t in TABLES}


def backfill(redo_all: bool = False) -> dict[str, int]:
    """Embed rows (missing ones, or all). Returns rows written per table.

    Stops early, keeping what it wrote, if Gemini fails (no key / quota).
    """
    done = {t: 0 for t in TABLES}
    first = True
    for table in TABLES:
        offset = 0
        while True:
            query = supabase.table(table).select("id, question_text")
            if redo_all:
                query = query.order("id").range(offset, offset + CHUNK - 1)
            else:
                # Written rows drop out of the NULL set, so always read from 0.
                query = query.is_("embedding", "null").limit(CHUNK)
            rows = query.execute().data
            if not rows:
                break
            if not first:
                time.sleep(PAUSE)
            first = False
            vectors = embed([r["question_text"] for r in rows], "RETRIEVAL_DOCUMENT")
            if vectors is None:
                print("embedding failed (key/rate limit?) — re-run to resume")
                return done
            # ponytail: one UPDATE per row, fine at 5k; batch via RPC if it gets slow
            for r, v in zip(rows, vectors):
                supabase.table(table).update({"embedding": v}).eq("id", r["id"]).execute()
            done[table] += len(rows)
            offset += CHUNK
            print(f"  {table}: {done[table]} embedded")
            if len(rows) < CHUNK:
                break
    return done


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--commit", action="store_true", help="write embeddings (default: dry run)")
    ap.add_argument("--all", action="store_true", help="re-embed every row, not just missing ones")
    args = ap.parse_args()

    print(f"missing embeddings: {missing_counts()}")
    if not args.commit:
        print("\nDry run — nothing written. Re-run with --commit.")
        return
    print(f"\nEmbedded: {backfill(redo_all=args.all)}")
    print(f"missing embeddings: {missing_counts()}")


if __name__ == "__main__":
    main()
