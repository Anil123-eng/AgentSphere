# Testing strategy

## Layers

| Layer                 | Tooling                              | Location                       |
| --------------------- | ------------------------------------ | ------------------------------ |
| API integration       | Vitest + Supertest + real PostgreSQL | `apps/api/test`                |
| Web component/utility | Vitest + React Testing Library       | `apps/web/src/**/*.test.ts(x)` |
| Python service        | pytest + FastAPI TestClient          | `services/knowledge/tests`     |
| End-to-end            | Playwright Chromium                  | `apps/web/tests/e2e`           |
| Build checks          | TypeScript, ESLint, Next build, tsup | CI                             |

API tests use `agentsphere_test`, not the development database. The suite runs migrations before
tests and truncates tenant/user data between cases. `fileParallelism` is disabled because the tests
share one database.

## Covered behaviours

- Registration creates tenant, owner membership and session atomically.
- Duplicate email and organization slug return 409.
- Login failure is generic.
- Cookies authenticate subsequent requests.
- Agent create, list, prompt v1, prompt v2, optimistic version conflict.
- Cross-tenant agent read and write return 404.
- Auditor can read but cannot create agents.
- Refresh rotation changes the token; replay revokes the new family.
- Platform tenant directory requires the platform admin flag.
- FastAPI rejects missing service token; chunking is deterministic and bounded.
- UI button accessibility, disabled loading state and utility class merging.

## Running

```bash
# Stack dependencies
docker compose up -d postgres redis

# API uses agentsphere_test; the compose init creates it on first volume initialisation.
npm run test:api

# Web
npm run test:web

# FastAPI
cd services/knowledge
.venv\Scripts\pytest          # Windows
# .venv/bin/pytest            # macOS/Linux

# E2E (API + web must be running)
npm run test:e2e
```

If the PostgreSQL volume predates `db/init/01-create-test-database.sql`, create the test database:

```bash
docker compose exec postgres createdb -U agentsphere agentsphere_test
```

## E2E setup

Playwright opens the web application at `http://localhost:3000`, registers a unique tenant, creates
an agent and checks the prompt version UI. It expects the API at `http://localhost:4000` and a
seeded database schema.

## CI

GitHub Actions runs TypeScript checks, lint, API/web tests, Python lint/tests, builds and Docker
image builds. A PostgreSQL and Redis service are provisioned for the test jobs.
