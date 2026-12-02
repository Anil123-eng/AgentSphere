-- Assessment 02: subscription simulation.
-- Records an append-only history of plan changes so the simulated billing
-- lifecycle (plan -> usage limits -> invoices) is auditable independently of
-- the generic audit log.

CREATE TABLE subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('free', 'pro', 'enterprise')),
  previous_plan text CHECK (previous_plan IS NULL OR previous_plan IN ('free', 'pro', 'enterprise')),
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

CREATE INDEX subscription_events_org_created_idx
  ON subscription_events (organization_id, created_at DESC);