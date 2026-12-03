# Assessment 14 — AI SaaS deployment: quota & operational cost controls

This increment adds tenant-scoped usage quotas and operational cost controls to
the AgentSphere API. It lets operators enforce per-organization limits on runs,
tokens, and cost, record usage, and track per-run cost snapshots. All data is
scoped to an organization so tenants are fully isolated.

## What was added

- **Contracts** (`packages/contracts/src/quota.ts`) — Zod schemas and TypeScript
  interfaces for `QuotaConfig`, `UsageRecord`, `CostSnapshot`, and
  `QuotaCheckResult`.
- **Migration** (`apps/api/migrations/0013_assessment14_quota_usage.sql`) —
  `quota_configs`, `usage_records`, and `cost_snapshots` tables, all scoped by
  `organization_id` with a foreign key to `organizations`.
- **Service** (`apps/api/src/modules/quota/quota.service.ts`) —
  `getQuotaConfig`, `setQuotaConfig`, `updateQuotaConfig`, `getUsage`,
  `recordUsage`, `checkQuota`, `recordCostSnapshot`, `getCostSnapshots`.
- **Routes** (`apps/api/src/modules/quota/quota.routes.ts`) — mounted at
  `/v1/quota`.
- **Integration with workflow runs** — `startWorkflowRun` now calls `checkQuota`
  before creating a run, so quota enforcement is done by the backend, not the UI.
- **Tests** (`apps/api/test/assessment14.integration.test.ts`) — 7 tests.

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

# Apply database migrations (creates quota tables)
TEST_DATABASE_URL='postgresql://agentsphere:agentsphere_dev_password@localhost:5432/agentsphere_test' npm run db:migrate
```

## Run tests

```bash
cd apps/api
TEST_DATABASE_URL='postgresql://agentsphere:agentsphere_dev_password@localhost:5432/agentsphere_test' npm run test:api -- assessment14
```

Expected result: 7 tests pass.

## Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/v1/quota/config` | session | Get the org's quota config |
| POST | `/v1/quota/config` | owner/builder | Create or update quota config |
| PATCH | `/v1/quota/config` | owner/builder | Partially update quota config |
| GET | `/v1/quota/usage` | session | List usage records for the org |
| POST | `/v1/quota/usage` | owner/builder | Record usage (runs/tokens/cost) |
| POST | `/v1/quota/check` | owner/builder/operator | Check if a run is allowed against quota |
| GET | `/v1/quota/costs` | session | List per-run cost snapshots |

Example: set a daily quota:

```http
POST /v1/quota/config
{
  "period": "day",
  "maxRunsPerDay": 10,
  "maxTokensPerDay": 1000,
  "maxCostUsdPerDay": 5.0,
  "maxConcurrentRuns": 3
}
```

Example: check before starting a run:

```http
POST /v1/quota/check
{
  "organizationId": "org-uuid",
  "estimatedTokens": 120,
  "estimatedCostUsd": 0.45
}
```

Response `{ "allowed": true, "remaining": { ... } }` or `{ "allowed": false, "reason": "..." }`.

## Design decisions

- **Backend enforcement.** `checkQuota` is invoked inside `startWorkflowRun`
  (`workflow.service.ts`) before a run is created, so the limit is enforced by
  the service layer, not simulated in the UI.
- **Tenant isolation.** Every quota/usage/cost query is filtered by
  `organization_id` derived from the authenticated session. One tenant cannot
  read or consume another tenant's quota.
- **No secrets in responses.** Quota/usage/cost data contains only aggregate
  counters and cost; no credentials or API keys are stored or returned.
- **Safe errors.** Validation failures return `400 VALIDATION_ERROR` with field
  details. Quota denials return `200` with `{ allowed: false, reason }` (the
  check endpoint is advisory); enforcement at run-start returns `409
  QUOTA_EXCEEDED`. No stack traces leak.

## Safe errors

Invalid input returns `400`. Quota config / usage record / not-found cases
return `400`, `404`, or `409` with a stable error code. No stack traces or
credentials are exposed in responses.
