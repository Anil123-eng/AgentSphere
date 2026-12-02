import logging
import time
import uuid
from datetime import UTC, datetime

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from .chunking import chunk_text
from .config import get_settings
from .schemas import ChunkRequest, ChunkResponse, HealthResponse
from .security import require_service_token

settings = get_settings()

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format='{"time":"%(asctime)s","level":"%(levelname)s","service":"%(name)s","message":"%(message)s"}',
)
logger = logging.getLogger(settings.service_name)

app = FastAPI(
    title="AgentSphere Knowledge Service",
    version="0.1.0",
    description=(
        "Bounded, stateless knowledge processing. PostgreSQL metadata remains owned by "
        "the Express business API; this service owns deterministic chunking and token estimation."
    ),
)


@app.middleware("http")
async def request_logging(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        logger.exception("Unhandled request failure request_id=%s", request_id)
        raise
    response.headers["x-request-id"] = request_id
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    logger.info(
        "request method=%s path=%s status=%s duration_ms=%s request_id=%s",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
        request_id,
    )
    return response


@app.exception_handler(ValueError)
async def value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"error": {"code": "INVALID_PROCESSING_REQUEST", "message": str(exc)}},
    )


@app.get("/healthz", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.service_name,
        timestamp=datetime.now(UTC).isoformat(),
    )


@app.get("/readyz", response_model=HealthResponse)
async def readiness() -> HealthResponse:
    return HealthResponse(
        status="ready",
        service=settings.service_name,
        timestamp=datetime.now(UTC).isoformat(),
    )


@app.post("/v1/chunk", response_model=ChunkResponse, dependencies=[Depends(require_service_token)])
async def create_chunks(request: ChunkRequest) -> ChunkResponse:
    return chunk_text(request)
