from fastapi import APIRouter

from .admin import router as admin_router
from .applications import router as applications_router
from .auth import router as auth_router
from .companies import router as companies_router
from .feedback import router as feedback_router
from .mock import router as mock_router
from .prep import router as prep_router
from .questions import router as questions_router
from .resume import router as resume_router
from .roadmaps import router as roadmaps_router
from .reviews import router as reviews_router
from .search import router as search_router
from .sandbox import router as sandbox_router
from .users import router as users_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(questions_router)
api_router.include_router(reviews_router)
api_router.include_router(search_router)
api_router.include_router(applications_router)
api_router.include_router(companies_router)
api_router.include_router(prep_router)
api_router.include_router(roadmaps_router)
api_router.include_router(resume_router)
api_router.include_router(mock_router)
api_router.include_router(sandbox_router)
api_router.include_router(feedback_router)
api_router.include_router(admin_router)
