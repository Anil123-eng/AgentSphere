# Assessment 03 — AI data architecture & reliability

This increment hardens the data model and the reliability guarantees around it: an
append-only **approval event** log with concurrency-safe decisions, and **idempotent**
execution so duplicate requests and safe retries cannot create duplicate runs.

## What was added

- **Approval events** (`migrations/0004_assessment03_approval_events.sql`) — an
  append-only `approval_events` table (`requested`/`approved`/`rejected`) with a unique
  `(approval_id, event_type)` constraint as a second line of defence against duplicate
  decision events.
- **Approvals module** (`apps/api/src/modules/approvals/`) — list, detail, event history
  and a `decision` endpoint. Deciding an approval:
  - locks the `approvals` row `FOR UPDATE` so two concurrent decisions cannot both win;
  - rejects a non-pending decision with `409 CONFLICT` and an expired one with
    `409 APPROVAL_EXPIRED`;
  - transitions the linked `step_runs` and `workflow_runs` (approve → succeeded,
    reject → skipped/cancelled) in the same transaction;
  - writes the event and an audit record atomically.
- **Idempotent execution** (`apps/api/src/modules/runs/run.service.ts`) — run creation
  accepts an `Idempotency-Key` header. The key, a hash of the request, and the response
  are stored in the existing `idempotency_keys` table within the run transaction:
  - replaying the same key + body returns the stored run with `200` (no new run);
  - reusing the key with a different body returns `409 IDEMPOTENCY_KEY_REUSED`;
  - a concurrent duplicate that loses the unique-constraint race re-reads and returns the
    winner's stored response, so both callers observe the same result.

## Design decisions

- **Events are immutable, state is mutable.** The `approvals` row reflects current state;
  `approval_events` is the replayable history. This separation is what makes the model
  auditable and safe to retry.
- **Atomicity via transactions.** A decision and all of its side effects (status, step/run
  transition, event, audit) commit together or not at all.
- **Concurrency by row locks, not application flags.** `SELECT ... FOR UPDATE` on the
  approval row serialises competing decisions; the unique idempotency constraint serialises
  competing run submissions.
- **Safe, honest errors.** Invalid transitions and replays return structured `4xx` errors
  with stable codes; internal failures never leak details.

## Setup & usage

Follow the root [README](../README.md#quick-start); migration `0004` applies automatically.

```bash
# Start a workflow that contains an approval step, then list pending approvals
curl -s http://localhost:4000/v1/approvals?status=pending -b cookies.txt

# Approve (or reject) — transitions the run and appends an event
curl -s -X POST http://localhost:4000/v1/approvals/<id>/decision \
  -H 'Content-Type: application/json' -d '{"decision":"approved","note":"ok"}' -b cookies.txt

# Idempotent run submission
curl -s -X POST http://localhost:4000/v1/agents/<id>/runs \
  -H 'Idempotency-Key: 2f1c-...' -H 'Content-Type: application/json' \
  -d '{"message":"Summarize the policy."}' -b cookies.txt
```

## Tests

```bash
npm run test:api -- assessment03
```

Covers approval success/reject transitions, double-decision and expiry conflicts,
role/tenant isolation, and idempotent replay plus key-reuse rejection. Captured output:
[assessment03-test-run.txt](assessment03-test-run.txt).