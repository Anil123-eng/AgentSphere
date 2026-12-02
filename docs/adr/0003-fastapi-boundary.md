# ADR 0003 — FastAPI service boundary

**Status:** Accepted

## Context

The project requires a Python/FastAPI service with a clearly bounded responsibility. Knowledge
ingestion needs deterministic processing that is easy to test independently, while PostgreSQL must
remain the single source of truth.

## Decision

FastAPI owns **stateless knowledge processing**: deterministic chunking, boundary selection, checksum
and approximate token estimation. It does not connect to PostgreSQL, does not authenticate end users
and does not own document metadata.

The Express API authenticates users, authorizes the tenant, persists documents/chunks and calls the
Python service with a shared service token. FastAPI is intended to stay on the private network.

## Consequences

- The Python service can be unit tested without a database.
- No dual-write or cross-service transaction is required.
- The API must handle timeout, retry and idempotency for the call; chunking the same input is
  deterministic, so retries are safe.
- The service is horizontally scalable and can be replaced without data migration.
- A future embedding/ranking service can sit behind the same boundary.
