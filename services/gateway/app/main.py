"""FastAPI model gateway (Assessment 06).

Endpoints:
  POST /v1/chat/completions   - route to a provider with optional fallback
  GET  /v1/providers          - list registered providers
  GET  /v1/providers/health   - health check all providers
  GET  /v1/metrics            - gateway usage metrics
  GET  /healthz               - service health
"""

import time
import uuid
from datetime import UTC, datetime

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse

from .providers import Gateway, MockProvider, ProviderError
from .schemas import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ProviderConfig,
    ProviderHealth,
    GatewayMetrics,
    ProviderKind,
)

app = FastAPI(
    title="AgentSphere Model Gateway",
    version="0.1.0",
    description=(
        "Provider-abstraction gateway for model inference. Supports timeout/retry "
        "policy, fallback providers, usage measurement and health checks."
    ),
)

gateway = Gateway()
gateway.register("mock", MockProvider(ProviderConfig(kind=ProviderKind.MOCK)))


@app.middleware("http")
async def request_logging(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        import logging

        logging.exception("Unhandled request failure request_id=%s", request_id)
        raise
    response.headers["x-request-id"] = request_id
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    import logging

    logger = logging.getLogger("agentsphere-gateway")
    logger.info(
        "request method=%s path=%s status=%s duration_ms=%s request_id=%s",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
        request_id,
    )
    return response


@app.exception_handler(ProviderError)
async def provider_error_handler(_request: Request, exc: ProviderError) -> JSONResponse:
    status = exc.status_code or 502
    return JSONResponse(
        status_code=status,
        content={"error": {"code": "PROVIDER_ERROR", "provider": exc.provider, "message": exc.message}},
    )


@app.get("/healthz")
async def health():
    return {"status": "ok", "service": "agentsphere-gateway", "timestamp": datetime.now(UTC).isoformat()}


@app.post("/v1/chat/completions", response_model=ChatCompletionResponse)
async def chat_completions(request: ChatCompletionRequest) -> ChatCompletionResponse:
    return await gateway.complete(request)


@app.post("/v1/chat/completions/stream")
async def chat_completions_stream(request: ChatCompletionRequest):
    """Streamed chat completion (SSE). Falls back to non-streaming if provider
    does not support streaming; each chunk is emitted as an SSE event."""
    response = await gateway.complete(request)

    async def event_stream():
        choice = response.choices[0]
        content = choice.message.content
        # Yield the content in small chunks to simulate streaming.
        words = content.split(" ")
        for i, word in enumerate(words):
            chunk = word + (" " if i < len(words) - 1 else "")
            yield f"data: {chunk}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.get("/v1/providers")
async def list_providers():
    return {"providers": gateway.list_providers()}


@app.get("/v1/providers/health", response_model=list[ProviderHealth])
async def providers_health():
    return await gateway.health_all()


@app.get("/v1/metrics", response_model=GatewayMetrics)
async def metrics():
    return gateway.metrics()
