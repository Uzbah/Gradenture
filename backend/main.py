import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException as StarletteHTTPException

from src.dependencies.exceptions import AppError
from src.dependencies.rate_limit import limiter
from src.routers import api_router
from src.services import issues_service

# Explicit path: load_dotenv() alone resolves from the CWD, so starting the
# server from another directory silently loads the wrong .env (or none).
load_dotenv(Path(__file__).resolve().parent / ".env")

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(_app: FastAPI):
    # At startup, not import: the offline checks import `app` without starting
    # it, so they never write issues to the database.
    issues_service.install()
    yield


app = FastAPI(
    title="Gradenture API",
    description="Gradenture REST API",
    version="1.0.0",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Registered before CORSMiddleware so CORS wraps it: an unhandled error then
# still carries CORS headers, and the browser shows "Internal server error"
# instead of an opaque "Failed to fetch". (The Exception handler further down
# runs outside CORS, so on its own it can't do that.)
@app.middleware("http")
async def catch_unhandled(request: Request, call_next):
    try:
        return await call_next(request)
    except Exception as exc:
        logger.exception(exc)
        return JSONResponse(status_code=500, content={"error": "Internal server error"})


# Same-origin (backend serves the UI) needs none; a separately hosted frontend
# (e.g. Vercel) is listed in CORS_ORIGINS, comma-separated.
_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
if os.getenv("NODE_ENV") == "development":
    _origins.append("http://localhost:5173")

app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/api/v1")
def api_root() -> dict:
    return {
        "message": "Gradenture API v1",
        "docs":    "/docs",
        "auth":    "/api/v1/auth/login",
    }


@app.exception_handler(AppError)
async def app_error_handler(_request: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content=exc.body)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    errors: dict[str, list[str]] = {}
    for err in exc.errors():
        loc = err.get("loc", ())
        field = str(loc[-1]) if loc else "body"
        # pydantic prefixes custom validator messages with "Value error, "
        msg = err.get("msg", "invalid").removeprefix("Value error, ")
        errors.setdefault(field, []).append(msg)
    return JSONResponse(status_code=400, content={"errors": errors})


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(
    _request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    if exc.status_code == 404:
        return JSONResponse(status_code=404, content={"error": "Not found"})
    if exc.status_code == 405:
        return JSONResponse(status_code=405, content={"error": "Method not allowed"})
    detail = exc.detail
    if isinstance(detail, dict):
        return JSONResponse(status_code=exc.status_code, content=detail)
    return JSONResponse(status_code=exc.status_code, content={"error": str(detail)})


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception(exc)
    return JSONResponse(status_code=500, content={"error": "Internal server error"})


class SPAStaticFiles(StaticFiles):
    """Client-side routes (/sandbox, /companies/<id>) get index.html so a refresh
    or a shared link works. API paths and missing files (anything with an
    extension, e.g. a stale /assets/x.js) still 404."""

    async def get_response(self, path: str, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            # scope["path"] is the URL path ("/api/v1/x"); `path` is OS-specific
            # (backslashes on Windows), so match on the URL.
            url = scope["path"]
            if exc.status_code != 404 or url.startswith("/api/") or "." in url.rsplit("/", 1)[-1]:
                raise
            return await super().get_response("index.html", scope)


_dist = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if os.path.exists(_dist):
    app.mount("/", SPAStaticFiles(directory=_dist, html=True), name="static")

if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", 3001))
    reload = os.getenv("NODE_ENV") == "development"
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=reload)
