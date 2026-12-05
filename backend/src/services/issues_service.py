"""Admin-only issues log: backend warnings and errors land in platform_issues.

install() hangs IssueHandler on the root logger, so every existing
logger.warning / .error / .exception call is captured without touching it.
Repeats of one failure are grouped by fingerprint (one row + a count), writes
happen on a background thread, and nothing here can fail or slow a request.
Admins read it in Admin → Issues (admin_service.list_issues).
"""
import hashlib
import logging
import os
import queue
import re
import sys
import threading
import time
import traceback
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Loggers that never become issues: the DB/HTTP clients the handler itself uses
# (a Supabase outage would otherwise log its own failed writes forever), and
# slowapi, whose "rate limit exceeded" is a user hitting a limit, not a fault,
# and carries their id or IP.
IGNORED = {"httpx", "httpcore", "hpack", "h2", "urllib3", "postgrest", "supabase",
           "gotrue", "supabase_auth", "realtime", "storage3", "slowapi", __name__}
# Recorded, but never alerted on: a failed alert email must not send another alert.
NO_ALERT = {"src.services.email_service"}
RETENTION_DAYS = 30

_BACKEND = os.path.normcase(str(Path(__file__).resolve().parents[2]))
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")
_JWT = re.compile(r"eyJ[\w-]+\.[\w-]+\.[\w-]+")


def scrub(text: str) -> str:
    """No personal data in the log: emails and tokens are masked."""
    return _JWT.sub("[token]", _EMAIL.sub("[email]", text))


def _where(exc: BaseException) -> str:
    """Innermost frame in our own code (not a library), as file:function."""
    frames = traceback.extract_tb(exc.__traceback__)
    ours = [f for f in frames
            if os.path.normcase(f.filename).startswith(_BACKEND) and "site-packages" not in f.filename]
    f = (ours or frames or [None])[-1]
    return f"{Path(f.filename).name}:{f.name}" if f else ""


def fingerprint(record: logging.LogRecord) -> str:
    """Same failure → same fingerprint. Uses the message *template*, so
    "failed for user A" and "failed for user B" group together; exceptions
    group by type + where they were raised (function, not line, so edits
    elsewhere in the file don't split an issue)."""
    exc = record.exc_info[1] if record.exc_info else None
    key = f"{record.name}|{type(exc).__name__}|{_where(exc)}" if exc else f"{record.name}|{record.msg}"
    return hashlib.sha256(key.encode()).hexdigest()[:32]


def to_issue(record: logging.LogRecord) -> dict:
    exc = record.exc_info[1] if record.exc_info else None
    try:
        message = record.getMessage()
    except Exception:  # bad format args: keep the template
        message = str(record.msg)
    if exc and type(exc).__name__ not in message:
        message = f"{type(exc).__name__}: {message}"
    detail = "".join(traceback.format_exception(*record.exc_info)) if exc else None
    return {
        "p_fingerprint": fingerprint(record),
        "p_level":       "error" if record.levelno >= logging.ERROR else "warning",
        "p_source":      record.name[:200],
        "p_message":     scrub(message)[:2000],
        "p_detail":      scrub(detail)[-8000:] if detail else None,  # tail: the innermost frames
    }


class IssueHandler(logging.Handler):
    def __init__(self, sink):
        super().__init__(logging.WARNING)
        self._sink = sink
        self._queue: queue.Queue = queue.Queue(maxsize=500)
        threading.Thread(target=self._run, daemon=True, name="issue-log").start()

    def emit(self, record: logging.LogRecord) -> None:
        if record.name.split(".")[0] in IGNORED or record.name in IGNORED:
            return
        try:
            self._queue.put_nowait(to_issue(record))
        except Exception:  # queue full (DB down + a flood) or an odd record: drop, never break the caller
            pass

    def _run(self) -> None:
        while True:
            issue = self._queue.get()
            try:
                self._sink(issue)
            except Exception as e:  # print, not log: logging here would feed back into this handler
                print(f"issue log: could not record ({type(e).__name__}): {issue['p_message'][:200]}",
                      file=sys.stderr)


_last_prune = 0.0


def record(issue: dict) -> None:
    """Sink for IssueHandler: upsert, alert super admins if due, prune daily."""
    from src.config.supabase import supabase
    from src.services import email_service

    result = supabase.rpc("record_platform_issue", issue).execute().data
    if result and result.get("alert") and issue["p_source"] not in NO_ALERT:
        admins = supabase.table("users").select("email").eq("role", "super_admin").execute().data
        email_service.send_issue_alert([a["email"] for a in admins], issue, result["count"])

    global _last_prune
    if time.time() - _last_prune > 86400:
        _last_prune = time.time()
        cutoff = (datetime.now(timezone.utc) - timedelta(days=RETENTION_DAYS)).isoformat()
        supabase.table("platform_issues").delete() \
            .eq("status", "resolved").lt("resolved_at", cutoff).execute()


def install() -> None:
    """Called once at server startup (main.py lifespan), not at import, so the
    offline checks never write to the database."""
    root = logging.getLogger()
    if any(isinstance(h, IssueHandler) for h in root.handlers):
        return
    if not root.handlers:
        # Python only prints warnings via its fallback while the root logger has
        # no handlers; adding ours would silence the console, so keep one.
        console = logging.StreamHandler()
        console.setFormatter(logging.Formatter("%(levelname)s %(name)s: %(message)s"))
        root.addHandler(console)
    root.addHandler(IssueHandler(record))
