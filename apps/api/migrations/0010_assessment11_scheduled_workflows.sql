-- Assessment 11: scheduled workflows table for cron-based workflow execution.
CREATE TABLE IF NOT EXISTS scheduled_workflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  workflow_id uuid NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  cron_expression text NOT NULL CHECK (char_length(cron_expression) BETWEEN 5 AND 100),
  next_run_at timestamptz NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, workflow_id, cron_expression)
);

CREATE INDEX IF NOT EXISTS scheduled_workflows_next_run_idx
  ON scheduled_workflows (next_run_at) WHERE enabled = true;
