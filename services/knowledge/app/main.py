import logging
import time
import uuid
from datetime import UTC, datetime
from uuid import UUID

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from .chunking import chunk_text
from .config import get_settings
from .embedding import default_provider
from .extraction import extract_text
from .schemas import (
    ChunkRequest,
    ChunkResponse,
    HealthResponse,
    IngestRequest,
    IngestResponse,
    IngestedChunk,
    ReindexRequest,
    ReindexResponse,
)
from .security import require_service_token
from .validate import (
    FileValidationResult,
    IngestionStatus,
    ALL_STATUSES,
    is_terminal,
    validate_file,
)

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
        "the Express business API; this service owns deterministic chunking, text "
        "extraction, embedding and ingestion status for the document pipeline."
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


# ---------------------------------------------------------------------------
# Ingestion endpoints (Assessment 05)
# ---------------------------------------------------------------------------

# In-memory ingestion ledger for this service boundary. The Express API owns
# the authoritative PostgreSQL metadata; this ledger tracks the processing
# lifecycle within the knowledge service for observability and re-indexing.
_ingestions: dict[str, dict] = {}


def _hash_content(content: str) -> str:
    import hashlib
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


@app.post("/v1/ingest", response_model=IngestResponse, dependencies=[Depends(require_service_token)])
async def ingest(request: IngestRequest) -> IngestResponse:
    """Validate, extract, chunk and embed a document for ingestion.

    The service is stateless with respect to PostgreSQL; it returns a
    deterministic ingestion result that the caller can persist. Re-ingesting
    the same content hash is idempotent when ``reindex`` is false.
    """
    started = time.perf_counter()
    content_bytes = request.content.encode("utf-8")

    # Validate the virtual "file" (filename derived from title).
    validation: FileValidationResult = validate_file(
        filename=request.title,
        content_bytes=content_bytes,
        declared_mime_type=request.mime_type,
    )

    content_hash = _hash_content(request.content)
    reindexed = bool(request.reindex)

    # Idempotency: same content hash already processed.
    existing = _ingestions.get(content_hash)
    if existing and not reindexed:
        return IngestResponse(**existing)

    # Mark processing.
    _ingestions[content_hash] = {
        "document_id": str(request.document_id or uuid.uuid4()),
        "status": IngestionStatus.PROCESSING,
    }

    # Extract text (for binary formats). Plain-text content passes through.
    extracted = extract_text(content_bytes, validation.mime_type)

    # Chunk the extracted text.
    chunk_request = ChunkRequest(
        document_id=request.document_id,
        text=extracted,
        chunk_size=900,
        overlap=120,
        preserve_paragraphs=True,
    )
    chunk_response = chunk_text(chunk_request)

    # Embed each chunk.
    provider = default_provider()
    chunks: list[IngestedChunk] = []
    for chunk in chunk_response.chunks:
        embedding_result = provider.embed(chunk.content)
        chunks.append(
            IngestedChunk(
                chunk_index=chunk.index,
                content=chunk.content,
                token_count=chunk.token_count,
                start_char=chunk.start_char,
                end_char=chunk.end_char,
                embedding=embedding_result.vector,
            )
        )

    result = IngestResponse(
        document_id=uuid.UUID(_ingestions[content_hash]["document_id"]),
        source_name=request.source_name,
        title=request.title,
        mime_type=validation.mime_type,
        status=IngestionStatus.READY,
        content_hash=content_hash,
        character_count=chunk_response.total_characters,
        chunk_count=len(chunks),
        chunks=chunks,
        processing_ms=round((time.perf_counter() - started) * 1000, 2),
        reindexed=reindexed,
    )

    _ingestions[content_hash] = result.model_dump()
    _ingestions[content_hash]["status"] = IngestionStatus.READY
    return result


@app.post(
    "/v1/ingest/{document_id}/status",
    response_model=IngestResponse,
    dependencies=[Depends(require_service_token)],
)
async def ingestion_status(document_id: UUID) -> IngestResponse:
    """Return the latest ingestion record for a document (best-effort lookup)."""
    for record in _ingestions.values():
        if str(record.get("document_id")) == str(document_id):
            return IngestResponse(**record)
    raise ValueError(f"Ingestion record not found for document {document_id}")


@app.post(
    "/v1/reindex",
    response_model=ReindexResponse,
    dependencies=[Depends(require_service_token)],
)
async def reindex(request: ReindexRequest) -> ReindexResponse:
    """Re-index a document by content hash. Forces re-processing."""
    started = time.perf_counter()
    # Find any ingestion record for this document id and re-run it.
    for record in _ingestions.values():
        if record.get("document_id") == str(request.document_id):
            # Re-run ingestion with reindex=true.
            req = IngestRequest(
                document_id=request.document_id,
                source_name=record["source_name"],
                title=record["title"],
                mime_type=record["mime_type"],
                content=record["chunks"][0]["content"] if record["chunks"] else "",
                reindex=True,
            )
            result = await ingest(req)
            return ReindexResponse(
                document_id=request.document_id,
                status=result.status,
                chunk_count=result.chunk_count,
                processing_ms=round((time.perf_counter() - started) * 1000, 2),
            )
    raise ValueError(f"No ingestion record found for document {request.document_id}")
