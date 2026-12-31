# AgentSphere

**Multi-tenant AI Agent, Knowledge & Workflow Automation Platform**

AgentSphere is a multi-tenant platform for building, managing, and executing AI agents, knowledge-processing services, and automated workflows with security, governance, and operational controls.

This repository contains the foundation release, including verified tenant isolation, secure authentication and sessions, an agent builder with immutable prompt versions, a tenant-aware PostgreSQL schema, and a bounded FastAPI knowledge-processing service.

---

## Overview

AgentSphere provides a foundation for securely operating autonomous AI agents across multiple organizations.

The platform combines:

- Multi-tenant identity and access management
- AI agent creation and prompt versioning
- External tool execution
- Workflow orchestration and scheduling
- Knowledge-processing infrastructure
- Quota and cost enforcement
- Runtime safety controls
- Security auditing and incident management
- Operational monitoring and automated testing

The primary objective is to enable controlled, secure, and observable AI agent execution.

---

## Features

### Tenancy and Identity

- Organization registration and memberships
- Organization switching
- Platform-administrator directory
- Organization-scoped resources
- Tenant-aware authorization

### Authentication and Session Security

- HttpOnly cookie-based sessions
- 15-minute access JWTs
- Opaque rotating refresh tokens
- Refresh-token family reuse detection and revocation
- bcrypt password hashing with cost factor 12
- Server-side role-based access control (RBAC)
- Password-strength validation during registration
- Forgot-password and password-reset functionality
- SHA-256-hashed single-use password-reset tokens
- One-hour password-reset token expiration

### Agent Builder

- Create, list, read, and update agents
- Optimistic concurrency control
- Immutable system prompt versions
- Prompt change notes
- Tenant-scoped agent management

### Audit Trail

Critical mutations are recorded with:

- Actor
- Organization / tenant
- Request ID
- IP address

### Tool Execution Engine

- HTTP tool execution
- AES-256-GCM encrypted secret storage
- Configurable execution timeouts
- Server-side secret handling
- Tool execution audit logging
- Execution endpoint: `POST /v1/tools/:id/execute`

### Workflow Automation

- Scheduled workflows with cron-style scheduling
- Idempotent workflow execution
- N+1 query fixes
- Agent-to-agent delegation
- Scoped delegation permissions

### Evaluation

- Evaluation dataset creation
- Evaluation run tracking

### Quota and Operational Cost Controls

**Assessment 14**

- Per-organization run limits
- Token usage limits
- Cost limits
- Backend-enforced quota checks before workflow creation
- Server-side quota enforcement
- Rejection of requests exceeding configured limits

### Safety and Incident Controls

**Assessment 15**

- Provider-specific circuit breakers
- Runtime execution guards
- Maximum step limits
- Maximum execution duration
- Cost limits
- Runaway-loop protection
- Tenant-isolated incident tracking

### Subscription Simulation

- Free, Pro, and Enterprise plan catalog
- Owner-only plan changes
- Monthly usage limits derived from selected plans
- Append-only plan-change history
- Usage-based invoice generation
- Payment simulation

See [docs/assessment02.md](docs/assessment02.md).

### Data Architecture and Reliability

- Append-only approval events
- Concurrency-safe approval and rejection decisions
- Idempotent execution
- `Idempotency-Key` support for safe retries

See [docs/assessment03.md](docs/assessment03.md).

### Platform Security

- AES-256-GCM encrypted secret storage
- Scoped API keys
- Per-agent tool allowlists
- Prompt-injection screening
- Output redaction

See [docs/assessment04.md](docs/assessment04.md).

### FastAPI Knowledge Service

- Stateless processing
- Deterministic text chunking
- Token estimation
- Service-token authentication
- Bounded processing interface

### Operations

- Docker Compose
- Health and readiness endpoints
- Prometheus metrics
- Structured and redacted logs
- Graceful shutdown
- Database migration runner
- CI workflow
- Automated tests

### Web Application

Responsive Next.js App Router workspace featuring:

- Overview
- Agents
- Analytics
- Knowledge
- Prompt history
- Settings
- Platform tenants
- Module pages
- Forgot-password and reset-password workflows
- Real-time password validation

---

## Architecture

```text
                           Browser
                              |
                       HttpOnly Cookies
                              |
                              v
                   Next.js 16 Web Application
                       apps/web
                   React 19 / App Router
                              |
                              v
                    Express 5 API
                       apps/api
                  Business Logic / RBAC
                  Transactions / Audit
                              |
                +-------------+-------------+
                |             |             |
                v             v             v
          PostgreSQL 16    Redis 7       FastAPI
          System of Record Queues/Cache   Knowledge
                                          Processing
```

### Architecture Responsibilities

**Express API**

The Express API is the authoritative business API and owns application writes, authorization, transactions, and business rules.

**PostgreSQL**

PostgreSQL is the system of record. Tenant IDs are derived from verified access tokens rather than trusted request-body values.

**Redis**

Redis supports queueing, caching, and other operational workloads.

**FastAPI**

The knowledge-processing service is stateless and receives only the text required for processing.

**Next.js**

The web application provides the user experience. Authorization decisions remain server-side.

**Shared Contracts**

Zod schemas and TypeScript interfaces maintain consistent request validation and response structures across the application.

For detailed architecture and service boundaries, see:

- [Architecture Documentation](docs/architecture.md)
- [API Reference](docs/api.md)

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript |
| UI | Tailwind CSS |
| Data Fetching | TanStack Query |
| Forms and Validation | React Hook Form, Zod |
| Backend API | Express 5, TypeScript |
| Knowledge Service | FastAPI, Python |
| Database | PostgreSQL 16 |
| Queue / Cache | Redis 7 |
| Authentication | JWT, rotating refresh tokens, HttpOnly cookies |
| Password Security | bcrypt |
| Secret Encryption | AES-256-GCM |
| Testing | Integration tests, Vitest, pytest, Playwright |
| Infrastructure | Docker Compose, CI |

---

## Quick Start

### Prerequisites

- Node.js 22+
- Docker Desktop
- Python 3.12+

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
cd AgentSphere
```

Replace the repository URL with your actual GitHub repository.

### 2. Configure Environment Variables

```bash
cp .env.example .env
```

Configure the required environment variables for your local environment.

The credentials in `.env.example` are development-only placeholders.

### 3. Install Dependencies

```bash
npm install
```

### 4. Start PostgreSQL and Redis

```bash
docker compose up -d postgres redis
```

The local PostgreSQL container is exposed on port **55432** to avoid conflicts with native PostgreSQL installations.

### 5. Run Database Migrations

```bash
npm run db:migrate
```

### 6. Seed Demo Data

```bash
npm run db:seed
```

---

## Running the Applications

### Express API

Open a terminal:

```bash
npm run dev:api
```

### Next.js Web Application

Open another terminal:

```bash
npm run dev:web
```

### FastAPI Knowledge Service

Open another terminal:

```bash
cd services/knowledge
python -m venv .venv
```

Windows:

```powershell
.venv\Scripts\pip install -e ".[dev]"
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

macOS / Linux:

```bash
source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000
```

---

## Application URLs

| Service | URL |
|---|---|
| Web Application | http://localhost:3100 |
| Express API | http://localhost:4000 |
| Swagger UI | http://localhost:4000/api-docs |
| OpenAPI JSON | http://localhost:4000/openapi.json |
| Knowledge Service Docs (Docker) | http://localhost:8100/docs |
| API Readiness | http://localhost:4000/readyz |
| Prometheus Metrics | http://localhost:4000/metrics |

---

## Demo Account

After database seeding, the demo account is:

```text
Email:    owner@demo.agentsphere.dev
Password: DemoPassw0rd!
```

**Security Notice:** Change or remove the demo account before any public deployment.

---

## Running the Full Docker Stack

To start the complete application stack:

```bash
cp .env.example .env
docker compose up --build
```

Docker Compose starts:

- PostgreSQL
- Redis
- FastAPI knowledge service
- Express API
- Next.js web application

The API container runs database migrations before starting.

To create the demo tenant and sample agents, run:

```bash
npm run db:seed
```

---

## Development Commands

| Command | Description |
|---|---|
| `npm run dev` | Build contracts and run API, web, and knowledge services |
| `npm run build` | Build contracts, API, and web |
| `npm run typecheck` | Type-check TypeScript workspaces |
| `npm run lint` | Run ESLint for API and web |
| `npm test` | Run API integration and web component tests |
| `npm run test:knowledge` | Run pytest for the FastAPI service |
| `npm run test:e2e` | Run Playwright against a running stack |
| `npm run db:migrate` | Apply checksum-verified SQL migrations |
| `npm run db:seed` | Seed demo tenant and agents idempotently |

---

## Repository Structure

```text
AgentSphere/
│
├── apps/
│   ├── api/                  # Express API, migrations, seeds, tests
│   └── web/                  # Next.js App Router application
│
├── packages/
│   └── contracts/            # Shared Zod schemas and TypeScript types
│
├── services/
│   └── knowledge/             # FastAPI processing service and pytest suite
│
├── db/
│   └── init/                  # Local database bootstrap
│
├── docs/
│   ├── architecture.md
│   ├── api.md
│   ├── security.md
│   ├── testing.md
│   ├── assessment02.md
│   ├── assessment03.md
│   ├── assessment04.md
│   ├── assessment14.md
│   └── assessment15.md
│
├── .github/
│   └── workflows/             # CI pipeline
│
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Testing

AgentSphere uses automated tests to validate application behavior, security, and reliability.

### API Integration Tests

The API tests run against a real PostgreSQL database named `agentsphere_test`.

They cover:

- Registration and authentication
- Session rotation and refresh-token reuse detection
- Role-based access control
- Organization and tenant isolation
- Agent CRUD operations
- Optimistic concurrency
- Tool execution
- Quota enforcement
- Safety and incident controls
- Cross-tenant access protection

The tests exercise real database constraints rather than replacing them with mocks.

### Run API Tests

```bash
npm run test:api
```

**Current test coverage:**

- 81 integration tests
- 15 test files

### Run Web Tests

```bash
npm run test:web
```

### Run Knowledge Service Tests

```bash
npm run test:knowledge
```

The FastAPI service has a separate pytest suite containing 45 tests.

### Run End-to-End Tests

```bash
npm run test:e2e
```

The Playwright suite registers a fresh tenant, creates an agent, and verifies the prompt-version interface against a running stack.

See [Testing Documentation](docs/testing.md).

---

## Assessment Documentation

| Assessment | Description |
|---|---|
| [Assessment 02](docs/assessment02.md) | Subscription Simulation |
| [Assessment 03](docs/assessment03.md) | Data Architecture and Reliability |
| [Assessment 04](docs/assessment04.md) | Platform Security |
| [Assessment 14](docs/assessment14.md) | Quota and Operational Cost Controls |
| [Assessment 15](docs/assessment15.md) | Safety Controls and Incident Response |

---

## Security

AgentSphere implements several security controls throughout its architecture.

- Untrusted input is validated with Zod on the server.
- Passwords are hashed using bcrypt with cost factor 12.
- Password-strength requirements are enforced during registration.
- Password-reset tokens are SHA-256 hashed before storage.
- Reset tokens are single-use and expire after one hour.
- Session cookies use `HttpOnly` and `SameSite=Lax`.
- Cookies are configured with `Secure` in production.
- State-changing requests with untrusted `Origin` values are rejected.
- Login, registration, and password-reset endpoints are rate-limited.
- Refresh-token reuse revokes the entire token family.
- Cross-tenant resource lookups return `404`.
- Logs redact authorization headers, cookies, passwords, and token fields.
- Secrets are excluded from Git.
- `.env.example` contains placeholders rather than production credentials.

For the role matrix and threat model, see [Security Documentation](docs/security.md).

---

## Design Records

The project includes Architecture Decision Records documenting important design choices.

- [ADR 0001 — PostgreSQL Access Layer](docs/adr/0001-database-access.md)
- [ADR 0002 — Session Model](docs/adr/0002-session-model.md)
- [ADR 0003 — FastAPI Service Boundary](docs/adr/0003-fastapi-boundary.md)

---

## Project Goals

AgentSphere focuses on providing a foundation for:

- Secure multi-tenant AI agent management
- Controlled autonomous workflow execution
- Reliable external tool integrations
- Operational cost and quota management
- Runtime safety and incident response
- Transparent execution and auditability
- Maintainable full-stack architecture

---

## License

Add your preferred open-source license here if you intend to distribute this project publicly.

---

**AgentSphere — Build, manage, and run AI agents with control.**
