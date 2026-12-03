-- Assessment 15: safety, circuit breaker, execution guard, and incident tables.
CREATE TABLE IF NOT EXISTS circuit_breakers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'closed' CHECK (state IN ('closed', 'open', 'half_open')),
  failure_count integer NOT NULL DEFAULT 0,
  success_count integer NOT NULL DEFAULT 0,
  next_retry_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id)
);

CREATE TABLE IF NOT EXISTS execution_guards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_run_id uuid NOT NULL,
  max_steps integer NOT NULL DEFAULT 50,
  max_duration_seconds integer NOT NULL DEFAULT 3600,
  max_cost_usd numeric(12, 4),
  steps_used integer NOT NULL DEFAULT 0,
  duration_seconds integer NOT NULL DEFAULT 0,
  cost_usd numeric(12, 4) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN (
    'cost_spike', 'runaway_loop', 'provider_outage', 'cross_tenant_access', 'incorrect_tool_execution'
  )),
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  description text NOT NULL,
  related_run_id uuid,
  related_provider_id uuid,
  detected_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS circuit_breakers_provider_idx ON circuit_breakers (provider_id);
CREATE INDEX IF NOT EXISTS circuit_breakers_state_idx ON circuit_breakers (state);
CREATE INDEX IF NOT EXISTS execution_guards_run_idx ON execution_guards (workflow_run_id);
CREATE INDEX IF NOT EXISTS execution_guards_status_idx ON execution_guards (status);
CREATE INDEX IF NOT EXISTS incidents_org_idx ON incidents (organization_id);
CREATE INDEX IF NOT EXISTS incidents_type_idx ON incidents (type);
CREATE INDEX IF NOT EXISTS incidents_severity_idx ON incidents (severity);
CREATE INDEX IF NOT EXISTS incidents_detected_idx ON incidents (detected_at);
