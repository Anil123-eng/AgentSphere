-- Assessment 07: agent orchestration engine hardening.
-- Adds step-level timeouts, workflow run cancellation, and idempotency keys
-- for tool actions so that orchestration is bounded, observable and safe to retry.

-- Step-level timeout (seconds) and idempotency key for tool actions.
ALTER TABLE workflow_steps
  ADD COLUMN timeout_seconds integer CHECK (timeout_seconds >= 1 AND timeout_seconds <= 3600),
  ADD COLUMN idempotency_key text;

-- Cancellation support on workflow runs and step runs.
ALTER TABLE workflow_runs
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancellation_reason text;

ALTER TABLE step_runs
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancellation_reason text;

CREATE INDEX workflow_runs_cancelled_idx ON workflow_runs (organization_id, cancelled_at) WHERE cancelled_at IS NOT NULL;
CREATE INDEX step_runs_cancelled_idx ON step_runs (organization_id, cancelled_at) WHERE cancelled_at IS NOT NULL;
