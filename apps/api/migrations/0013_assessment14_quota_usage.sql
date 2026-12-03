-- Assessment 14: quota and operational cost control tables.
CREATE TABLE IF NOT EXISTS quota_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  period text NOT NULL DEFAULT 'day' CHECK (period IN ('day', 'month')),
  max_runs_per_day integer,
  max_tokens_per_day integer,
  max_cost_usd_per_day numeric(12, 4),
  max_concurrent_runs integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, period)
);

CREATE TABLE IF NOT EXISTS usage_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  runs_count integer NOT NULL DEFAULT 0,
  tokens_used integer NOT NULL DEFAULT 0,
  cost_usd numeric(12, 4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, period_start)
);

CREATE TABLE IF NOT EXISTS cost_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  run_id uuid,
  model text,
  provider text,
  tokens_used integer NOT NULL DEFAULT 0,
  cost_usd numeric(12, 4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quota_configs_org_idx ON quota_configs (organization_id);
CREATE INDEX IF NOT EXISTS usage_records_org_idx ON usage_records (organization_id);
CREATE INDEX IF NOT EXISTS usage_records_period_idx ON usage_records (period_start, period_end);
CREATE INDEX IF NOT EXISTS cost_snapshots_org_idx ON cost_snapshots (organization_id);
CREATE INDEX IF NOT EXISTS cost_snapshots_run_idx ON cost_snapshots (run_id);
CREATE INDEX IF NOT EXISTS cost_snapshots_created_idx ON cost_snapshots (created_at);
