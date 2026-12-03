-- Assessment 12: agent delegation table for multi-agent collaboration.
CREATE TABLE IF NOT EXISTS agent_delegations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  delegating_agent_id uuid NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  target_agent_id uuid NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, delegating_agent_id, target_agent_id),
  CHECK (delegating_agent_id <> target_agent_id)
);

CREATE INDEX IF NOT EXISTS agent_delegations_delegating_idx
  ON agent_delegations (organization_id, delegating_agent_id);
