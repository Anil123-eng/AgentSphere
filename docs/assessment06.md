# Assessment 06 — FastAPI model gateway

This increment adds a provider-abstraction model gateway as a FastAPI service
(`services/gateway/`). It sits between the Express API and model providers,
handling request validation, timeout/retry policy, fallback, usage measurement
and provider health checks.

## What was added

- **Provider abstraction** (`services/gateway/app/providers.py`) —
  `AbstractProvider` interface with `MockProvider` (deterministic, offline)
  and `HttpProvider` (upstream HTTP with timeout/retry). Providers are
  registered by name and can be looked up at request time.
- **Request validation** (`services/gateway/app/schemas.py`) — Pydantic
  schemas for `ChatCompletionRequest`, provider config, and responses.
  All input is validated before reaching a provider.
- **Timeout/retry policy** — `HttpProvider` accepts
  `timeout_seconds` and `max_retries`; transient failures are retried with
  backoff before surfacing a `ProviderError`.
- **Fallback** — `Gateway.complete()` tries the primary provider, and on
  failure transparently retries with a configured `fallback_provider`.
  Both failures are reported in a single structured error.
- **Usage measurement** — every successful call records input/output tokens
  and estimated cost micros per provider, exposed via `GET /v1/metrics`.
- **Provider health endpoints** — `GET /v1/providers/health` returns
  health status and latency for every registered provider.
- **Streaming** — `POST /v1/chat/completions/stream` returns SSE events.
- **Tests** (`services/gateway/tests/test_gateway.py`) — cover mock
  provider success, streaming, provider list, health, metrics and invalid
  input rejection.

## Setup

```bash
cd services/gateway
python -m venv .venv
.venv\Scripts\pip install -e ".[dev]"   # Windows
# source .venv/bin/activate && pip install -e ".[dev]"  # macOS/Linux
```

Run tests:

```bash
.venv\Scripts\python -m pytest tests/
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/healthz` | Service health |
| POST | `/v1/chat/completions` | Chat completion (provider routing + fallback) |
| POST | `/v1/chat/completions/stream` | Streamed chat completion (SSE) |
| GET | `/v1/providers` | List registered providers |
| GET | `/v1/providers/health` | Health check all providers |
| GET | `/v1/metrics` | Gateway usage metrics |

## Design decisions

- **Fail closed.** Provider errors return `502 PROVIDER_ERROR` with the
  provider name and message; no internal details leak.
- **Mock provider by default.** The gateway registers a deterministic mock
  provider so it works offline without API keys.
- **Provider config references secrets only.** `api_key_ref` is a reference
  identifier, never the plaintext key.
- **Stateless gateway.** All state (provider configs, usage metrics) lives
  in memory per process; production deployments should back this with Redis
  or PostgreSQL.

## Safe errors

Invalid input returns `422`. Provider failures return `502` with a stable
error code. No stack traces or credentials are exposed.
