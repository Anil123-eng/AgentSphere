-- Assessment 07: add request_hash to workflow_runs for idempotency verification.
ALTER TABLE workflow_runs
  ADD COLUMN request_hash text;
