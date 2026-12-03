# Assessment 15 — AI incident simulation: safety controls & incident response

This increment adds runtime safety guards and incident tracking to the AgentSphere
API. It provides circuit breakers for provider outages, execution guards to stop
runaway agent loops, cost/duration/step limits, incident recording, and tenant
isolated incident review. Model output and external tool calls are treated as
untrusted.

## What was added

- **Contracts** (`packages/contracts/src/safety.ts`) — Zod schemas and TypeScript
  interfaces for `CircuitBreaker`, `ExecutionGuard`, `Incident`, and
  `SafetyCheckResult`.
- **Migration** (`apps/api/migrations/0014_assessment15_safety_incidents.sql`) —
  `circuit_breakers`, `execution_guards`, and `incidents` tables. Incidents are
  scoped by `organization_id` for tenant isolation.
- **Service** (`apps/api/src/modules/safety/safety.service.ts`) —
  `getCircuitBreaker`, `listCircuitBreakers`, `recordCircuitBreakerEvent`,
  `createExecutionGuard`, `getExecutionGuard`, `checkExecution`,
  `recordIncident`, `getIncident`, `listIncidents`, `resolveIncident`.
- **Routes** (`apps/api/src/modules/safety/safety.routes.ts`) — mounted at
  `/v1/safety`.
- **Integration with workflow steps** — `executeWorkflowSteps` consults the
  execution guard for each step and stops the run when the step limit is
  exceeded (runaway loop protection).
- **Tests** (`apps/api/test/assessment15.integration.test.ts`) — 12 tests.

## Setup

Prerequisites: PostgreSQL running (local on port 5432 or via Docker Compose on
55432) and Node dependencies installed.

```bash
# From the repo root
cd apps/api

# Install dependencies (once)
npm install

# Build shared contracts (needed before the API imports new quota/safety types)
cd ../packages/contracts
npm install
npm run build
cd ../api

# Apply database migrations (creates safety tables; quota tables from assessment 14
# must already be applied)
TEST_DATABASE_URL='postgresql://agentsphere:agentsphere_dev_password@localhost:5432/agentsphere_test' npm run db:migrate
```

## Run tests

```bash
cd apps/api
TEST_DATABASE_URL='postgresql://agentsphere_dev_password@localhost:5432/agentsphere_test' npm run test:api -- assessment15
```

Expected result: 12 tests pass.

## Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/v1/safety/circuit-breakers` | session | List all circuit breakers |
| GET | `/v1/safety/circuit-breakers/:providerId` | session | Get one circuit breaker |
| POST | `/v1/safety/circuit-breakers/:providerId/events` | owner/builder/operator | Record success/failure event |
| POST | `/v1/safety/execution-guards` | owner/builder | Create an execution guard for a run |
| GET | `/v1/safety/execution-guards/:id` | session | Get an execution guard |
| POST | `/v1/safety/execution-guards/check` | owner/builder/operator | Check if a step is allowed (enforces limits) |
| POST | `/v1/safety/incidents` | owner/builder | Record an incident |
| GET | `/v1/safety/incidents` | session | List incidents for the org |
| GET | `/v1/safety/incidents/:id` | session | Get one incident |
| PATCH | `/v1/safety/incidents/:id/resolve` | owner/builder | Resolve an incident |

Example: record a provider failure (opens the circuit breaker after threshold):

```http
POST /v1/safety/circuit-breakers/prov-uuid/events
{ "success": false }
```

Example: create an execution guard (runaway loop protection):

```http
POST /v1/safety/execution-guards
{
  "workflowRunId": "run-uuid",
  "maxSteps": 10,
  "maxDurationSeconds": 300,
  "maxCostUsd": 2.0
}
```

Example: check a step (returns `allowed: false` when a limit would be exceeded):

```http
POST /v1/safety/execution-guards/check
{
  "workflowRunId": "run-uuid",
  "stepIncrement": 1,
  "durationSeconds": 5,
  "costUsd": 0.1
}
```

## Design decisions

- **Circuit breaker.** Tracks failures per provider. When the failure count
  reaches the threshold, the breaker opens and subsequent calls are rejected
  until recovery. Successes transition an open/half-open breaker back to closed.
  Providers are treated as untrusted; transient failures are isolated rather
  than cascading.
- **Execution guard (runaway loop protection).** Each workflow run can have a
  guard limiting steps, duration, and cost. `executeWorkflowSteps` checks the
  guard before every step; when a limit would be exceeded the guard is stopped
  and the run is rejected with `409 STEP_LIMIT_EXCEEDED`. This prevents runaway
  agent loops from consuming unbounded time or cost.
- **Tenant isolation.** Incidents are scoped by `organization_id` from the
  authenticated session. One tenant cannot list, read, or resolve another
  tenant's incidents (cross-tenant access returns `404`).
- **Incident types.** `cost_spike`, `runaway_loop`, `provider_outage`,
  `cross_tenant_access`, `incorrect_tool_execution`. Each records severity,
  description, related run/provider, and optional resolution.
- **No secrets exposed.** Circuit breakers, guards, and incidents store only
  operational metadata (counts, timestamps, descriptions). No credentials or
  API keys are stored.
- **Safe errors.** Validation failures return `400`. Not-found returns `404`.
  Enforcement rejections return `409` with a stable code. No stack traces leak.

## RCA / prevention summary (incident simulation)

| Incident | Detection | Prevention |
|----------|-----------|------------|
| Token-cost spike | `cost_spike` incident + cost snapshots | Daily cost quota (assessment 14) blocks runs over budget |
| Runaway agent loop | `runaway_loop` incident + execution guard stopped | Step/duration/cost guard halts the run mid-execution |
| Provider outage | `provider_outage` incident + circuit breaker open | Circuit breaker stops calls to failing provider |
| Cross-tenant retrieval | `cross_tenant_access` incident | All queries filtered by `organization_id`; access denied |
| Incorrect tool execution | `incorrect_tool_execution` incident | Tool schema validation rejects unknown/invalid parameters |
