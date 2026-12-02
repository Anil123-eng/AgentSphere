# Architecture

## Service boundaries and data ownership

| Entity group                       | Authoritative owner      | Notes                                   |
| ---------------------------------- | ------------------------ | --------------------------------------- |
| Organizations, users, memberships  | Express API / PostgreSQL | Identity and tenant roster              |
| Access/refresh sessions            | Express API / PostgreSQL | Refresh tokens stored as SHA-256 hashes |
| Agents, prompt versions            | Express API / PostgreSQL | Prompt rows are immutable               |
| Providers, tools, agent-tool links | Express API / PostgreSQL | Secrets are external references only    |
| Knowledge sources/documents/chunks | Express API / PostgreSQL | FastAPI never writes database rows      |
| Workflows, runs, step runs         | Express API / PostgreSQL | Durable state and idempotency keys      |
| Agent runs, traces, provider calls | Express API / PostgreSQL | Forensic execution record               |
| Usage, approvals, invoices, audit  | Express API / PostgreSQL | Governance and billing simulation       |
| Chunk calculations                 | FastAPI                  | Stateless, deterministic processing     |
| Cache and queues                   | Redis                    | No authoritative business state         |

FastAPI receives text plus chunking parameters and returns chunks, checksum and token estimates.
It never sees tenant credentials and cannot read tenant data. This keeps the Python boundary small
and testable while PostgreSQL remains the single system of record.

## Request lifecycle

1. Request ID is assigned or validated; every response carries `x-request-id`.
2. Security headers, CORS and origin validation run before body handlers.
3. State-changing browser requests from unknown origins are rejected.
4. Authentication reads the `as_access` cookie or a Bearer token and verifies JWT signature,
   issuer, audience and expiry.
5. Tenant and role come from verified claims. Route handlers never accept an organization ID from
   the body for tenant selection.
6. Zod validates body, query and route parameters.
7. Repositories execute parameterized SQL with `organization_id` in every tenant-owned query.
8. Multi-row mutations run inside a transaction.
9. Errors use a consistent envelope with code, message, optional details and request ID.
10. Audit entries capture actor, tenant, action, resource, request ID and IP where relevant.

## Multi-tenancy

- Tenant-owned tables include `organization_id` and tenant-leading indexes.
- Composite foreign keys `(resource_id, organization_id)` prevent linking records across tenants at
  the database layer for agents, prompts, knowledge, tools and workflows.
- Cross-tenant resource reads intentionally return **404**, avoiding resource enumeration.
- Platform administrators receive a separate, explicitly authorized metadata endpoint.
- The audit log accepts a nullable organization for future platform-level events.

A future hardening step can add PostgreSQL row-level security with a separate non-owner application
role. The current defense is layered: verified session context, explicit tenant predicates,
composite foreign keys, integration tests and RBAC.

## Concurrency and transactions

- **Agent updates** use optimistic concurrency. Clients submit the current `version`; the update
  increments it in a single `UPDATE ... WHERE version = $n`. A stale write returns
  `409 VERSION_CONFLICT`.
- **Prompt version creation** locks the parent agent row, computes the next version and inserts it
  in the same transaction. A unique `(agent_id, version)` constraint is the final guard.
- **Registration** creates organization, user, membership, session and audit entry in one
  transaction.
- **Refresh rotation** locks the token row with `FOR UPDATE`, marks it revoked, inserts the
  replacement and links `replaced_by` atomically.
- **Tenant switching** validates membership and rotates the refresh token in one transaction.

## API conventions

- Base path: `/v1`.
- Success: `{ "data": ..., "meta": { "requestId", "pagination?" } }`.
- Error: `{ "error": { "code", "message", "details?", "requestId" } }`.
- Pagination: `page` (1-based), `pageSize` (max 100), with `total` and `totalPages`.
- Authentication: httpOnly access cookie or `Authorization: Bearer <jwt>`.
- OpenAPI 3.1 is served at `/openapi.json` and Swagger UI at `/api-docs`.

## Redis and background processing

Redis is connected with lazy reconnect and exposed in readiness checks. The schema includes
`job_failures` and tenant-scoped `idempotency_keys` so knowledge ingestion and workflow execution can
use BullMQ retry/idempotency patterns without changing the data model. Redis is not authoritative.

## Failure behaviour

- `/healthz` is a liveness probe and does not depend on external services.
- `/readyz` checks PostgreSQL and Redis and returns `503` with check details when unavailable.
- The API logs structured JSON with redaction and grace-fully drains HTTP, Redis and PostgreSQL on
  `SIGTERM`/`SIGINT`.
- Migration runner uses an advisory lock, checksums applied migrations and refuses changed history.
- External AI provider calls are not part of this foundation slice; their tables and trace hooks are
  present.

## Deployment topology

```text
Internet
  │ HTTPS
  ▼
Reverse proxy / TLS
  ├── Next.js (port 3000)
  ├── Express API (port 4000)
  └── FastAPI (internal, port 8000)
        │
        ├── Managed PostgreSQL
        └── Managed Redis
```

Only the web app should be publicly reachable in production. The API can be same-origin behind the
proxy; FastAPI should remain on the private network and require the service token.

## Trade-offs

- **Raw `pg` + SQL migrations** instead of a full ORM: explicit tenant predicates, database features
  and predictable queries. The cost is manual row mapping, contained in repositories.
- **Server-side cookie session** instead of localStorage tokens: XSS token theft is reduced and
  refresh rotation is simple. The cost is CSRF attention, handled with SameSite and origin checks.
- **Stateless Python service** instead of Python-owned data: one authoritative database, simpler
  recovery. The cost is a network hop for chunking.
- **Scaffolded tables** for future modules: migrations are ready, but no unfinished endpoints are
  exposed.
