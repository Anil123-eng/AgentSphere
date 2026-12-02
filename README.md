# AgentSphere

Multi-tenant AI agent, knowledge and workflow automation platform. This repository contains the
foundation release: verified tenants, secure sessions, a working agent builder with immutable
prompt versions, a tenant-aware PostgreSQL schema for the full domain, and a bounded FastAPI
knowledge-processing service.

## What is implemented

- **Tenancy and identity** — organization registration, memberships, organization switching and a
  platform-administrator directory.
- **Authentication** — httpOnly cookie sessions, 15-minute access JWTs, opaque rotating refresh
  tokens, token-family reuse revocation, bcrypt password hashing and server-side RBAC.
- **Agent builder** — create/list/read/update agents, optimistic concurrency, and immutable system
  prompt versions with change notes.
- **Audit trail** — critical mutations recorded with actor, tenant, request ID and IP.
- **Full domain schema** — tools, knowledge, workflows, runs, traces, provider calls, usage limits,
  approvals, billing simulation, idempotency keys and job failures are provisioned for the next
  increments.
- **Subscription simulation** — plan catalog (free/pro/enterprise), owner-only plan changes that
  re-derive the enforced monthly usage limits, append-only plan-change history, and invoice
  generation/payment derived from real usage (see [docs/assessment02.md](docs/assessment02.md)).
- **Data architecture & reliability** — append-only approval events with concurrency-safe
  approve/reject decisions, and idempotent execution via `Idempotency-Key` for safe retries
  (see [docs/assessment03.md](docs/assessment03.md)).
- **Platform security** — AES-256-GCM encrypted secret storage, scoped API keys, per-agent tool
  allowlists, prompt-injection screening and output redaction
  (see [docs/assessment04.md](docs/assessment04.md)).
- **FastAPI boundary** — stateless deterministic chunking and token estimation, authenticated with a
  service token.
- **Operations** — Docker Compose, health/readiness, Prometheus metrics, structured redacted logs,
  graceful shutdown, database migration runner, CI workflow and tests.
- **UI** — responsive App Router workspace for overview, agents, prompt history, settings, platform
  tenants and scaffolded module pages.

## Architecture

```text
Browser
  │  httpOnly session cookies
  ▼
Next.js 16 (apps/web) ───────► Express 5 API (apps/api) ───────► PostgreSQL 16
  App Router, TanStack Query       business rules, RBAC,             system of record
  React Hook Form + Zod            transactions, audit
                                        │
                                        ├───────────────────────► Redis 7 (queues/cache)
                                        │
                                        └───────────────────────► FastAPI (services/knowledge)
                                                                  stateless chunking
```

- The **Express API** is the only business API and owns all authoritative writes.
- **PostgreSQL** is the system of record. Tenant IDs are always derived from the verified access
  token, never from request bodies.
- **FastAPI** is deliberately stateless and receives only the text it must process.
- **Next.js** renders the experience; it never makes authorization decisions.

See [docs/architecture.md](docs/architecture.md) for service boundaries, ownership and concurrency
decisions, and [docs/api.md](docs/api.md) for the endpoint reference and error codes.

## Quick start

Prerequisites: Node.js 22+, Docker Desktop, Python 3.12+.

```bash
cp .env.example .env
npm install
docker compose up -d postgres redis
npm run db:migrate
npm run db:seed
```

The local PostgreSQL container is exposed on **port 55432** to avoid collisions with a native
PostgreSQL installation. All credentials in `.env.example` are development-only placeholders.

Run the applications:

```bash
# terminal 1 — Express API
npm run dev:api

# terminal 2 — Next.js
npm run dev:web

# terminal 3 — FastAPI knowledge service
cd services/knowledge
python -m venv .venv
.venv\Scripts\pip install -e ".[dev]"   # Windows
# source .venv/bin/activate && pip install -e ".[dev]"  # macOS/Linux
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

Open:

| Service                | URL                                |
| ---------------------- | ---------------------------------- |
| Web app                | http://localhost:3000              |
| API                    | http://localhost:4000              |
| Swagger UI             | http://localhost:4000/api-docs     |
| OpenAPI JSON           | http://localhost:4000/openapi.json |
| Knowledge service docs | http://localhost:8000/docs         |
| API readiness          | http://localhost:4000/readyz       |
| Metrics                | http://localhost:4000/metrics      |

Demo credentials after seeding:

```text
Email:    owner@demo.agentsphere.dev
Password: DemoPassw0rd!
```

Change or remove the demo account before any public deployment.

## Full Docker stack

```bash
cp .env.example .env
docker compose up --build
```

Compose starts PostgreSQL, Redis, the FastAPI service, the API and the web application. The API
container runs migrations before starting. Run `npm run db:seed` from the host afterwards if you want
the demo tenant and sample agents.

## Commands

| Command                  | Purpose                                                 |
| ------------------------ | ------------------------------------------------------- |
| `npm run dev`            | Build contracts, then run API + web + knowledge service |
| `npm run build`          | Build contracts, API and web                            |
| `npm run typecheck`      | Type-check all TypeScript workspaces                    |
| `npm run lint`           | ESLint for API and web                                  |
| `npm test`               | API integration tests + web component tests             |
| `npm run test:knowledge` | pytest for the FastAPI service                          |
| `npm run test:e2e`       | Playwright against a running stack                      |
| `npm run db:migrate`     | Apply checksum-verified SQL migrations                  |
| `npm run db:seed`        | Idempotent demo tenant and agents                       |

## Repository layout

```text
apps/api                 Express API, SQL migrations, seed, integration tests
apps/web                 Next.js App Router application
packages/contracts       Shared Zod request schemas and TypeScript response types
services/knowledge       FastAPI chunking service and pytest suite
db/init                  Local database bootstrap (test database)
docs                     Architecture, security, ADRs, Postman collection
.github/workflows        CI pipeline
```

## Testing

API tests run against a real PostgreSQL database (`agentsphere_test`) and exercise registration,
session rotation/reuse detection, RBAC, tenant isolation, agent CRUD and optimistic concurrency.
They do not replace database constraints with mocks.

```bash
npm run test:api
npm run test:web
npm run test:knowledge
```

The Playwright suite registers a fresh tenant, creates an agent and checks the prompt version
surface. See [docs/testing.md](docs/testing.md).

## Security notes

- All untrusted input is validated with Zod on the server.
- Cookies are `httpOnly`, `SameSite=Lax`, and `Secure` in production.
- State-changing requests with an untrusted `Origin` are rejected.
- Login/registration are rate-limited.
- Refresh-token reuse revokes the entire token family.
- Cross-tenant resource lookups return `404`.
- Logs redact authorization headers, cookies and password/token fields.
- Secrets are excluded from Git; `.env.example` contains placeholders only.

See [docs/security.md](docs/security.md) for the role matrix and threat model.

## Design records

- [ADR 0001 — PostgreSQL access layer](docs/adr/0001-database-access.md)
- [ADR 0002 — Session model](docs/adr/0002-session-model.md)
- [ADR 0003 — FastAPI service boundary](docs/adr/0003-fastapi-boundary.md)
