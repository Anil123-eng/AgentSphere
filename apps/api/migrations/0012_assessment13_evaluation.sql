-- Assessment 13: evaluation framework tables.
CREATE TABLE IF NOT EXISTS eval_datasets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, name)
);

CREATE TABLE IF NOT EXISTS eval_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id uuid NOT NULL REFERENCES eval_datasets(id) ON DELETE CASCADE,
  input text NOT NULL CHECK (char_length(input) BETWEEN 1 AND 10000),
  expected_output text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS eval_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id uuid NOT NULL REFERENCES eval_datasets(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  total_cases integer NOT NULL DEFAULT 0,
  passed_cases integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS eval_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eval_run_id uuid NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
  eval_case_id uuid NOT NULL REFERENCES eval_cases(id) ON DELETE CASCADE,
  actual_output text,
  score numeric NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 1),
  passed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS eval_datasets_org_idx ON eval_datasets (organization_id);
CREATE INDEX IF NOT EXISTS eval_cases_dataset_idx ON eval_cases (dataset_id);
CREATE INDEX IF NOT EXISTS eval_runs_dataset_idx ON eval_runs (dataset_id);
CREATE INDEX IF NOT EXISTS eval_runs_agent_idx ON eval_runs (agent_id);
CREATE INDEX IF NOT EXISTS eval_results_run_idx ON eval_results (eval_run_id);
