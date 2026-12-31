import logging
import time
import uuid

from fastapi import Depends, FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text
from sqlalchemy.exc import DataError, IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api import appointments, assistant, auth, doctors, management
from app.core.config import settings
from app.core.database import get_db

logger = logging.getLogger("careslot.api")

app = FastAPI(title="CareSlot API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"],
    expose_headers=["X-Request-ID"],
)
app.state.limiter = auth.limiter


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    incoming_id = request.headers.get("X-Request-ID", "").strip()
    request_id = incoming_id[:64] if incoming_id and incoming_id.isascii() else uuid.uuid4().hex
    started = time.perf_counter()
    response = await call_next(request)
    duration_ms = (time.perf_counter() - started) * 1000
    response.headers["X-Request-ID"] = request_id
    logger.info(
        "%s %s status=%s duration_ms=%.2f request_id=%s",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
        request_id,
    )
    return response


@app.exception_handler(RateLimitExceeded)
async def rate_limit_error(_: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(status_code=429, content={"error": {"code": "rate_limit_exceeded", "message": str(exc.detail)}})


@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"error": {"code": "http_error", "message": exc.detail}})


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    content = jsonable_encoder({"error": {"code": "validation_error", "message": "Request validation failed", "details": exc.errors()}})
    return JSONResponse(status_code=422, content=content)


@app.exception_handler(IntegrityError)
async def integrity_error(_: Request, exc: IntegrityError) -> JSONResponse:
    return JSONResponse(status_code=409, content={"error": {"code": "conflict", "message": "The requested change conflicts with existing data"}})


@app.exception_handler(DataError)
async def data_error(_: Request, exc: DataError) -> JSONResponse:
    """A value PostgreSQL cannot store (an id beyond int4, a NUL byte) is bad input, not a server fault."""
    return JSONResponse(status_code=422, content={"error": {"code": "invalid_value", "message": "A value in the request is out of range"}})


@app.exception_handler(Exception)
async def unexpected_error(_: Request, exc: Exception) -> JSONResponse:
    """Keep the error shape consistent for clients; Starlette still logs the traceback."""
    return JSONResponse(status_code=500, content={"error": {"code": "server_error", "message": "Something went wrong. Please try again."}})


@app.get("/health")
def health(db: Session = Depends(get_db)) -> JSONResponse:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return JSONResponse(status_code=503, content={"status": "degraded", "database": "unavailable"})
    return JSONResponse(status_code=200, content={"status": "ok", "database": "ok"})


app.include_router(auth.router, prefix="/api/v1")
app.include_router(doctors.router, prefix="/api/v1")
app.include_router(appointments.router, prefix="/api/v1")
app.include_router(management.router, prefix="/api/v1")
app.include_router(assistant.router, prefix="/api/v1")
