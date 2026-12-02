# API reference

The Express API is served at `http://localhost:4000`. OpenAPI 3.1 is generated from the route
definitions, so the interactive Swagger UI at `/api-docs` is always the source of truth.

## Conventions

All business endpoints are under `/v1`. Responses use a consistent envelope:

```json
{
  "data": {},
  "meta": {
    "requestId": "01J...",
    "pagination": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 }
  }
}
```

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": [{ "path": "body.email", "message": "Invalid email" }],
    "requestId": "01J..."
  }
}
```

Every response includes `x-request-id`. Pagination defaults to `page=1`, `pageSize=20` and is capped
at 100.

## Authentication

Browser clients authenticate with httpOnly cookies set by register/login:

- `as_access` — 15-minute access JWT, path `/`
- `as_refresh` — opaque refresh token, path `/v1/auth`

Non-browser clients may send `Authorization: Bearer <access token>` using the `accessToken` value
returned by register/login. Tenant context is always derived from the token; there is no
`organizationId` request parameter for tenant selection.

## Endpoints

| Method | Path                                | Role                        | Description                                             |
| ------ | ----------------------------------- | --------------------------- | ------------------------------------------------------- |
| GET    | `/healthz`                          | public                      | Liveness; no external dependencies                      |
| GET    | `/readyz`                           | public                      | PostgreSQL and Redis readiness                          |
| GET    | `/metrics`                          | public (network-restricted) | Prometheus metrics                                      |
| POST   | `/v1/auth/register`                 | public                      | Create user, organization, owner membership and session |
| POST   | `/v1/auth/login`                    | public                      | Authenticate; optional `organizationSlug`               |
| POST   | `/v1/auth/refresh`                  | refresh cookie              | Rotate refresh token and reissue access token           |
| POST   | `/v1/auth/logout`                   | refresh cookie              | Revoke the token family and clear cookies               |
| GET    | `/v1/auth/me`                       | authenticated               | Session, organization, role and memberships             |
| POST   | `/v1/auth/switch-organization`      | authenticated               | Switch within memberships; rotates refresh token        |
| GET    | `/v1/organizations/current`         | any member                  | Current tenant details                                  |
| PATCH  | `/v1/organizations/current`         | owner                       | Rename the tenant                                       |
| GET    | `/v1/organizations/current/members` | any member                  | Membership roster                                       |
| GET    | `/v1/platform/organizations`        | platform admin              | Cross-tenant metadata                                   |
| GET    | `/v1/agents`                        | any member                  | Paginated list; `status`, `q`, `page`, `pageSize`       |
| POST   | `/v1/agents`                        | owner, builder              | Create agent and prompt version 1                       |
| GET    | `/v1/agents/:id`                    | any member                  | Agent detail with current prompt                        |
| PATCH  | `/v1/agents/:id`                    | owner, builder              | Update configuration; requires `version`                |
| GET    | `/v1/agents/:id/prompts`            | any member                  | Immutable prompt history, newest first                  |
| POST   | `/v1/agents/:id/prompts`            | owner, builder              | Create the next prompt version                          |
| GET    | `/v1/agents/:id/prompts/:version`   | any member                  | Single historical version                               |
| GET    | `/v1/subscription`                  | any member                  | Current plan, usage limits and available plans          |
| POST   | `/v1/subscription/plan`             | owner                       | Change plan; syncs enforced monthly usage limits        |
| GET    | `/v1/subscription/events`           | any member                  | Append-only plan-change history                         |
| GET    | `/v1/subscription/invoices`         | any member                  | List simulated invoices; optional `status` filter       |
| POST   | `/v1/subscription/invoices`         | owner                       | Generate an open invoice for the current period         |
| GET    | `/v1/subscription/invoices/:id`     | any member                  | Single invoice detail                                   |
| POST   | `/v1/subscription/invoices/:id/pay` | owner                       | Mark an open invoice as paid (simulated)                |
| GET    | `/v1/approvals`                     | any member                  | List approvals; optional `status` filter                |
| GET    | `/v1/approvals/:id`                 | any member                  | Approval detail                                         |
| GET    | `/v1/approvals/:id/events`          | any member                  | Append-only approval event history                      |
| POST   | `/v1/approvals/:id/decision`        | owner, builder              | Approve/reject; transitions the workflow run            |
| GET    | `/v1/agents/:id/tools`              | any member                  | Agent tool allowlist                                    |
| PUT    | `/v1/agents/:id/tools`              | owner, builder              | Replace the agent tool allowlist                        |
| PUT    | `/v1/tools/:id/secret`              | owner, builder              | Store an encrypted secret reference (AES-256-GCM)       |
| DELETE | `/v1/tools/:id/secret`              | owner, builder              | Remove the encrypted secret reference                   |
| GET    | `/v1/api-keys`                      | any member                  | List scoped API keys (never returns plaintext)          |
| POST   | `/v1/api-keys`                      | owner                       | Create a scoped API key (plaintext shown once)          |
| POST   | `/v1/api-keys/:id/revoke`           | owner                       | Revoke an API key                                       |

Execution endpoints (`POST /v1/agents/:id/runs`, `GET /v1/runs`, `GET /v1/runs/:id`,
`GET /v1/usage/summary`) accept either an interactive session or a scoped API key
(`Authorization: Bearer ask_...`). API keys must carry the matching scope (`runs:write`
for execution, `runs:read` for reads). Run creation also honours an `Idempotency-Key`
header for safe retries.

Cross-tenant resource IDs return `404`. Insufficient role returns `403`.

## Error codes

| Code                  | Status | Meaning                                          |
| --------------------- | ------ | ------------------------------------------------ |
| `VALIDATION_ERROR`    | 400    | Zod validation failed; `details` lists fields    |
| `UNAUTHENTICATED`     | 401    | Missing, expired or invalid credentials          |
| `INVALID_CREDENTIALS` | 401    | Email/password mismatch (generic)                |
| `FORBIDDEN`           | 403    | Authenticated but role/flag not permitted        |
| `NOT_FOUND`           | 404    | Missing resource, including cross-tenant IDs     |
| `CONFLICT`            | 409    | Duplicate email, slug or other unique constraint |
| `VERSION_CONFLICT`    | 409    | Stale optimistic-concurrency version             |
| `IDEMPOTENCY_KEY_REUSED` | 409 | Idempotency key reused with a different request  |
| `APPROVAL_EXPIRED`    | 409    | Approval decision attempted after expiry         |
| `PROMPT_INJECTION_DETECTED` | 400 | Prompt content failed injection screening      |
| `RATE_LIMITED`        | 429    | Request limit exceeded                           |
| `USAGE_LIMIT_EXCEEDED`| 429    | A plan or operator usage limit was reached       |
| `INTERNAL_ERROR`      | 500    | Unexpected failure; details are not exposed      |

## Postman

Import `docs/postman/AgentSphere.postman_collection.json` and
`docs/postman/AgentSphere.local.postman_environment.json`. Send **Register** or **Login** first; the
Postman cookie jar carries the httpOnly session for subsequent requests.
