# Assessment 02 — Subscription and usage simulation

This increment adds the subscription/billing simulation surface on top of the existing
tenancy, agent, prompt-version, tool-registry, knowledge, execution and usage features. The
business rules live in the Express API and PostgreSQL, never in the UI.

## What was added

- **Plan catalog** (`apps/api/src/modules/subscription/plan-catalog.ts`) — a single source of
  truth for the `free`, `pro` and `enterprise` plans: monthly price, included monthly
  allowances (agent runs, input/output tokens) and overage rates.
- **Subscription API** (`/v1/subscription`) — read the current plan and the usage limits that
  are actually enforced, change plan (owner only), and read the append-only plan-change history.
- **Invoice simulation** (`/v1/subscription/invoices`) — generate an open invoice for the
  current month from real `usage_events`, list/filter invoices, and mark an open invoice paid.
- **Plan → limit enforcement** — changing plan upserts the monthly `usage_limits` rows that the
  execution service already checks before every run, so a downgrade can immediately block runs
  that exceed the new allowance. Unlimited (enterprise) plans disable the managed limits.
- **History table** (`migrations/0003_assessment02_subscription.sql`) — `subscription_events`
  records every plan transition with actor and timestamp, independent of the generic audit log.
- **Tests** (`apps/api/test/assessment02.integration.test.ts`) — success, invalid input,
  authorization and failure paths against a real PostgreSQL database.

## Setup

Follow the repository root [README](../README.md#quick-start). The only new step is that the
migration runner picks up `0003_assessment02_subscription.sql` automatically:

```bash
cp .env.example .env
npm install
docker compose up -d postgres redis
npm run db:migrate
npm run db:seed
npm run dev:api
```

## Usage

Authenticate (register/login) to obtain the httpOnly session cookie, then:

```bash
# Current plan, enforced limits and available plans
curl -s http://localhost:4000/v1/subscription -b cookies.txt

# Upgrade to Pro (owner only). This also raises the enforced monthly run limit.
curl -s -X POST http://localhost:4000/v1/subscription/plan \
  -H 'Content-Type: application/json' -d '{"plan":"pro"}' -b cookies.txt

# Generate an open invoice for the current period from accumulated usage
curl -s -X POST http://localhost:4000/v1/subscription/invoices -b cookies.txt

# Pay it (simulated)
curl -s -X POST http://localhost:4000/v1/subscription/invoices/<id>/pay -b cookies.txt
```

## Design decisions

- **Catalog in code, state in the database.** Prices and allowances are constants so they are
  reviewable and testable; the mutable per-tenant state (current plan, usage, invoices) lives in
  PostgreSQL as the system of record.
- **Plan changes re-derive limits, not the client.** The request body carries only the target
  plan. The server recomputes and persists the enforced limits, closing the door on clients
  sending their own quotas.
- **Invoices are derived, immutable-ish records.** Generation reads the current month's
  `usage_events`, computes overage line items, and writes a single `open` invoice. A unique
  `(organization_id, period_start, period_end)` constraint makes duplicate generation a clean
  `409 CONFLICT` rather than a double charge.
- **Payment is a guarded state transition.** Only `open`/`past_due` invoices can be paid, and the
  row is locked `FOR UPDATE` so concurrent payment attempts cannot both succeed.
- **Safe errors only.** Invalid input returns `400 VALIDATION_ERROR` with field details; role
  failures return `403`; cross-tenant lookups return `404`; conflicts return `409`. No stack
  traces, credentials or internal details are exposed.

## Tests

```bash
npm run test:api -- assessment02
```

The suite registers fresh tenants, upgrades plans, asserts the enforced `usage_limits` row in the
database, exercises owner-only authorization with builder/operator members, and covers the
duplicate-invoice and double-payment failure paths.