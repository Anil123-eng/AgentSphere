-- Assessment 07: allow 'cancelled' status on step_runs for cancellation support.
ALTER TABLE step_runs
  DROP CONSTRAINT step_runs_status_check,
  ADD CONSTRAINT step_runs_status_check
    CHECK (status IN ('queued', 'running', 'waiting_approval', 'succeeded', 'failed', 'skipped', 'cancelled'));
