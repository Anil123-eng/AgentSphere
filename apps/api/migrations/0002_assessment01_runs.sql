-- Assessment 01: run provenance for workflow-driven agent executions.

ALTER TABLE agent_runs
  ADD COLUMN source text NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'workflow')),
  ADD COLUMN workflow_run_id uuid;

ALTER TABLE agent_runs
  ADD CONSTRAINT agent_runs_workflow_run_fkey
  FOREIGN KEY (workflow_run_id, organization_id)
  REFERENCES workflow_runs (id, organization_id)
  ON DELETE SET NULL (workflow_run_id);

CREATE INDEX agent_runs_workflow_idx
  ON agent_runs (organization_id, workflow_run_id)
  WHERE workflow_run_id IS NOT NULL;
