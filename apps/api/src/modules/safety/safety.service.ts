import type {
  CheckExecutionInput,
  CircuitBreaker,
  ExecutionGuard,
  ExecutionGuardInput,
  Incident,
  RecordCircuitBreakerEventInput,
  RecordIncidentInput,
  SafetyCheckResult,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, notFound } from '../../lib/errors.js';

interface CircuitBreakerRow {
  id: string;
  provider_id: string;
  state: string;
  failure_count: number;
  success_count: number;
  next_retry_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface ExecutionGuardRow {
  id: string;
  workflow_run_id: string;
  max_steps: number;
  max_duration_seconds: number;
  max_cost_usd: number | null;
  steps_used: number;
  duration_seconds: number;
  cost_usd: number;
  status: string;
  created_at: Date;
  updated_at: Date;
}

interface IncidentRow {
  id: string;
  organization_id: string;
  type: string;
  severity: string;
  description: string;
  related_run_id: string | null;
  related_provider_id: string | null;
  detected_at: Date;
  resolved_at: Date | null;
  resolution: string | null;
  created_at: Date;
}

function mapCircuitBreaker(row: CircuitBreakerRow): CircuitBreaker {
  return {
    id: row.id,
    providerId: row.provider_id,
    state: row.state as CircuitBreaker['state'],
    failureCount: row.failure_count,
    successCount: row.success_count,
    nextRetryAt: row.next_retry_at ? new Date(row.next_retry_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapExecutionGuard(row: ExecutionGuardRow): ExecutionGuard {
  return {
    id: row.id,
    workflowRunId: row.workflow_run_id,
    maxSteps: row.max_steps,
    maxDurationSeconds: row.max_duration_seconds,
    maxCostUsd: row.max_cost_usd === null ? null : Number(row.max_cost_usd),
    stepsUsed: row.steps_used,
    durationSeconds: row.duration_seconds,
    costUsd: Number(row.cost_usd),
    status: row.status as ExecutionGuard['status'],
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapIncident(row: IncidentRow): Incident {
  return {
    id: row.id,
    organizationId: row.organization_id,
    type: row.type as Incident['type'],
    severity: row.severity as Incident['severity'],
    description: row.description,
    relatedRunId: row.related_run_id,
    relatedProviderId: row.related_provider_id,
    detectedAt: new Date(row.detected_at).toISOString(),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
    resolution: row.resolution,
  };
}

export async function getCircuitBreaker(providerId: string): Promise<CircuitBreaker | null> {
  const result = await query<CircuitBreakerRow>(
    `SELECT id, provider_id, state, failure_count, success_count,
            next_retry_at, created_at, updated_at
     FROM circuit_breakers
     WHERE provider_id = $1`,
    [providerId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return mapCircuitBreaker(row);
}

export async function listCircuitBreakers(): Promise<CircuitBreaker[]> {
  const result = await query<CircuitBreakerRow>(
    `SELECT id, provider_id, state, failure_count, success_count,
            next_retry_at, created_at, updated_at
     FROM circuit_breakers
     ORDER BY created_at DESC`,
  );
  return result.rows.map(mapCircuitBreaker);
}

export async function recordCircuitBreakerEvent(
  auth: AuthContext,
  input: RecordCircuitBreakerEventInput,
  meta: { ip?: string; requestId?: string },
): Promise<CircuitBreaker> {
  return withTransaction(async (client) => {
    const existing = await client.query<CircuitBreakerRow>(
      `SELECT id, provider_id, state, failure_count, success_count,
              next_retry_at, created_at, updated_at
       FROM circuit_breakers
       WHERE provider_id = $1`,
      [input.providerId],
    );

    const now = new Date();
    let row: CircuitBreakerRow;
    let state: string;
    let failureCount: number;
    let successCount: number;
    let nextRetryAt: Date | null;

    if (existing.rows[0]) {
      const current = existing.rows[0];
      failureCount = current.failure_count;
      successCount = current.success_count;
      state = current.state;
      nextRetryAt = current.next_retry_at;

      if (input.success) {
        successCount += 1;
        if (state === 'half_open' || state === 'open') {
          state = 'closed';
          failureCount = 0;
          nextRetryAt = null;
        }
      } else {
        failureCount += 1;
        if (state === 'closed' || state === 'half_open') {
          state = 'open';
          nextRetryAt = new Date(now.getTime() + 300 * 1000); // default 5 min recovery
        }
      }
    } else {
      failureCount = input.success ? 0 : 1;
      successCount = input.success ? 1 : 0;
      state = input.success ? 'closed' : 'open';
      nextRetryAt = input.success ? null : new Date(now.getTime() + 300 * 1000);
    }

    if (existing.rows[0]) {
      const updated = await client.query<CircuitBreakerRow>(
        `UPDATE circuit_breakers
         SET state = $2, failure_count = $3, success_count = $4,
             next_retry_at = $5, updated_at = now()
         WHERE provider_id = $1
         RETURNING id, provider_id, state, failure_count, success_count,
                  next_retry_at, created_at, updated_at`,
        [input.providerId, state, failureCount, successCount, nextRetryAt],
      );
      row = updated.rows[0]!;
    } else {
      const created = await client.query<CircuitBreakerRow>(
        `INSERT INTO circuit_breakers
           (provider_id, state, failure_count, success_count, next_retry_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, provider_id, state, failure_count, success_count,
                  next_retry_at, created_at, updated_at`,
        [input.providerId, state, failureCount, successCount, nextRetryAt],
      );
      row = created.rows[0]!;
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'circuit_breaker.event',
      resourceType: 'circuit_breaker',
      resourceId: row.id,
      metadata: { providerId: input.providerId, success: input.success, state },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapCircuitBreaker(row);
  });
}

export async function createExecutionGuard(
  auth: AuthContext,
  input: ExecutionGuardInput,
  meta: { ip?: string; requestId?: string },
): Promise<ExecutionGuard> {
  return withTransaction(async (client) => {
    const existing = await client.query<{ id: string }>(
      'SELECT id FROM execution_guards WHERE workflow_run_id = $1',
      [input.workflowRunId],
    );
    if (existing.rows[0]) {
      throw new AppError(409, 'EXECUTION_GUARD_EXISTS', 'An execution guard already exists for this run.');
    }

    const created = await client.query<ExecutionGuardRow>(
      `INSERT INTO execution_guards
         (workflow_run_id, max_steps, max_duration_seconds, max_cost_usd)
       VALUES ($1, $2, $3, $4)
       RETURNING id, workflow_run_id, max_steps, max_duration_seconds,
                max_cost_usd, steps_used, duration_seconds, cost_usd,
                status, created_at, updated_at`,
      [input.workflowRunId, input.maxSteps, input.maxDurationSeconds, input.maxCostUsd ?? null],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'execution_guard.created',
      resourceType: 'execution_guard',
      resourceId: created.rows[0]!.id,
      metadata: { workflowRunId: input.workflowRunId, maxSteps: input.maxSteps },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapExecutionGuard(created.rows[0]!);
  });
}

export async function getExecutionGuard(workflowRunId: string): Promise<ExecutionGuard | null> {
  const result = await query<ExecutionGuardRow>(
    `SELECT id, workflow_run_id, max_steps, max_duration_seconds, max_cost_usd,
            steps_used, duration_seconds, cost_usd, status, created_at, updated_at
     FROM execution_guards
     WHERE workflow_run_id = $1`,
    [workflowRunId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return mapExecutionGuard(row);
}

export async function checkExecution(
  auth: AuthContext,
  input: CheckExecutionInput,
): Promise<SafetyCheckResult> {
  const guard = await getExecutionGuard(input.workflowRunId);
  if (!guard) {
    throw notFound('Execution guard not found for this run.');
  }
  if (guard.status !== 'active') {
    return { allowed: false, reason: 'Execution guard is not active.' };
  }

  // Circuit breaker check is provider-agnostic here; guards are per-run.
  const nextSteps = guard.stepsUsed + input.stepIncrement;
  const nextDuration = guard.durationSeconds + input.durationSeconds;
  const nextCost = guard.costUsd + input.costUsd;

  let reason: string | undefined;
  if (nextSteps > guard.maxSteps) {
    reason = `Step limit of ${guard.maxSteps} would be exceeded (would be ${nextSteps}).`;
  } else if (nextDuration > guard.maxDurationSeconds) {
    reason = `Duration limit of ${guard.maxDurationSeconds}s would be exceeded (would be ${nextDuration}s).`;
  } else if (guard.maxCostUsd !== null && nextCost > guard.maxCostUsd) {
    reason = `Cost limit of $${guard.maxCostUsd} would be exceeded (would be $${nextCost.toFixed(4)}).`;
  }

  if (reason) {
    await query(
      `UPDATE execution_guards
       SET status = 'stopped', updated_at = now()
       WHERE workflow_run_id = $1`,
      [input.workflowRunId],
    );
    await recordAuditViaPool(auth, 'execution_guard.stopped', input.workflowRunId, {
      reason,
      maxSteps: guard.maxSteps,
      stepsUsed: nextSteps,
      maxDurationSeconds: guard.maxDurationSeconds,
      durationSeconds: nextDuration,
      maxCostUsd: guard.maxCostUsd,
      costUsd: nextCost,
    });
    return { allowed: false, reason };
  }

  await query(
    `UPDATE execution_guards
     SET steps_used = $2, duration_seconds = $3, cost_usd = $4, updated_at = now()
     WHERE workflow_run_id = $1`,
    [input.workflowRunId, nextSteps, nextDuration, nextCost],
  );

  return { allowed: true };
}

async function recordAuditViaPool(
  auth: AuthContext,
  action: string,
  resourceId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await query(
    `INSERT INTO audit_logs
       (organization_id, actor_user_id, action, resource_type, resource_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [auth.organizationId, auth.userId, action, 'execution_guard', resourceId, JSON.stringify(metadata)],
  );
}

export async function recordIncident(
  auth: AuthContext,
  input: RecordIncidentInput,
  meta: { ip?: string; requestId?: string },
): Promise<Incident> {
  return withTransaction(async (client) => {
    const created = await client.query<IncidentRow>(
      `INSERT INTO incidents
         (organization_id, type, severity, description, related_run_id, related_provider_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, organization_id, type, severity, description, related_run_id,
                related_provider_id, detected_at, resolved_at, resolution, created_at`,
      [auth.organizationId, input.type, input.severity, input.description,
       input.relatedRunId ?? null, input.relatedProviderId ?? null],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'incident.recorded',
      resourceType: 'incident',
      resourceId: created.rows[0]!.id,
      metadata: { type: input.type, severity: input.severity },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapIncident(created.rows[0]!);
  });
}

export async function getIncident(
  auth: AuthContext,
  incidentId: string,
): Promise<Incident> {
  const result = await query<IncidentRow>(
    `SELECT id, organization_id, type, severity, description, related_run_id,
            related_provider_id, detected_at, resolved_at, resolution, created_at
     FROM incidents
     WHERE organization_id = $1 AND id = $2`,
    [auth.organizationId, incidentId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Incident not found.');
  return mapIncident(row);
}

export async function listIncidents(auth: AuthContext): Promise<Incident[]> {
  const result = await query<IncidentRow>(
    `SELECT id, organization_id, type, severity, description, related_run_id,
            related_provider_id, detected_at, resolved_at, resolution, created_at
     FROM incidents
     WHERE organization_id = $1
     ORDER BY detected_at DESC`,
    [auth.organizationId],
  );
  return result.rows.map(mapIncident);
}

export async function resolveIncident(
  auth: AuthContext,
  incidentId: string,
  resolution: string,
  meta: { ip?: string; requestId?: string },
): Promise<Incident> {
  return withTransaction(async (client) => {
    const updated = await client.query<IncidentRow>(
      `UPDATE incidents
       SET resolved_at = now(), resolution = $3
       WHERE organization_id = $1 AND id = $2
       RETURNING id, organization_id, type, severity, description, related_run_id,
                related_provider_id, detected_at, resolved_at, resolution, created_at`,
      [auth.organizationId, incidentId, resolution],
    );
    if (!updated.rows[0]) throw notFound('Incident not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'incident.resolved',
      resourceType: 'incident',
      resourceId: incidentId,
      metadata: { resolution },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapIncident(updated.rows[0]!);
  });
}
