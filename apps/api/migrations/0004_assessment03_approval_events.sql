-- Assessment 03: append-only approval event log.
-- Every approval decision (approve/reject) writes an immutable event so the
-- governance history can be replayed and audited independently of the mutable
-- approvals row. Combined with the existing idempotency_keys table this gives
-- safe retries and duplicate-event protection for execution and approvals.

CREATE TABLE approval_events (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  approval_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('requested', 'approved', 'rejected')),
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (approval_id, event_type),
  FOREIGN KEY (approval_id) REFERENCES approvals (id) ON DELETE CASCADE
);

CREATE INDEX approval_events_org_created_idx
  ON approval_events (organization_id, created_at DESC);
CREATE INDEX approval_events_approval_idx
  ON approval_events (approval_id, created_at ASC);