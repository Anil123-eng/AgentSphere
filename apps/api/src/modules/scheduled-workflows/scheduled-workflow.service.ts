import type {
  CreateScheduledWorkflowInput,
  ScheduledWorkflow,
  UpdateScheduledWorkflowInput,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';

interface ScheduledWorkflowRow {
  id: string;
  workflowId: string;
  workflowName: string;
  cronExpression: string;
  nextRunAt: Date | null;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SCHEDULED_WORKFLOW_SELECT = `
  SELECT s.id, s.workflow_id AS "workflowId", w.name AS "workflowName",
         s.cron_expression AS "cronExpression", s.next_run_at AS "nextRunAt",
         s.enabled, s.created_at AS "createdAt", s.updated_at AS "updatedAt"
  FROM scheduled_workflows s
  JOIN workflows w ON w.id = s.workflow_id AND w.organization_id = s.organization_id
`;

function mapScheduledWorkflow(row: ScheduledWorkflowRow): ScheduledWorkflow {
  return {
    id: row.id,
    workflowId: row.workflowId,
    workflowName: row.workflowName,
    cronExpression: row.cronExpression,
    nextRunAt: row.nextRunAt ? new Date(row.nextRunAt).toISOString() : null,
    enabled: row.enabled,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

async function validateCronExpression(cron: string): Promise<void> {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new AppError(400, 'INVALID_CRON', 'Cron expression must have exactly 5 fields.');
  }
}

export async function listScheduledWorkflows(
  auth: AuthContext,
): Promise<ScheduledWorkflow[]> {
  const result = await query<ScheduledWorkflowRow>(
    `${SCHEDULED_WORKFLOW_SELECT}
     WHERE s.organization_id = $1
     ORDER BY s.next_run_at ASC NULLS LAST, s.created_at DESC`,
    [auth.organizationId],
  );
  return result.rows.map(mapScheduledWorkflow);
}

export async function getScheduledWorkflow(
  auth: AuthContext,
  scheduleId: string,
): Promise<ScheduledWorkflow> {
  const result = await query<ScheduledWorkflowRow>(
    `${SCHEDULED_WORKFLOW_SELECT}
     WHERE s.organization_id = $1 AND s.id = $2`,
    [auth.organizationId, scheduleId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Scheduled workflow not found.');
  return mapScheduledWorkflow(row);
}

export async function createScheduledWorkflow(
  auth: AuthContext,
  input: CreateScheduledWorkflowInput,
  meta: { ip?: string; requestId?: string },
): Promise<ScheduledWorkflow> {
  await validateCronExpression(input.cronExpression);

  return withTransaction(async (client) => {
    const workflow = await client.query<{ id: string }>(
      'SELECT id FROM workflows WHERE organization_id = $1 AND id = $2',
      [auth.organizationId, input.workflowId],
    );
    if (!workflow.rows[0]) throw notFound('Workflow not found.');

    const nextRunAt = new Date();
    nextRunAt.setMinutes(nextRunAt.getMinutes() + 1);

    const created = await client.query<ScheduledWorkflowRow>(
      `INSERT INTO scheduled_workflows
         (organization_id, workflow_id, cron_expression, next_run_at, enabled)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, workflow_id AS "workflowId", cron_expression AS "cronExpression",
                next_run_at AS "nextRunAt", enabled, created_at AS "createdAt",
                updated_at AS "updatedAt"`,
      [auth.organizationId, input.workflowId, input.cronExpression, nextRunAt, input.enabled],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'scheduled_workflow.created',
      resourceType: 'scheduled_workflow',
      resourceId: created.rows[0]!.id,
      metadata: { workflowId: input.workflowId, cronExpression: input.cronExpression },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    // Single joined lookup for the workflow name (avoids N+1).
    const row = await client.query<ScheduledWorkflowRow & { workflowName: string }>(
      `SELECT s.id, s.workflow_id AS "workflowId", w.name AS "workflowName",
              s.cron_expression AS "cronExpression", s.next_run_at AS "nextRunAt",
              s.enabled, s.created_at AS "createdAt", s.updated_at AS "updatedAt"
       FROM scheduled_workflows s
       JOIN workflows w ON w.id = s.workflow_id AND w.organization_id = s.organization_id
       WHERE s.id = $1 AND s.organization_id = $2`,
      [created.rows[0]!.id, auth.organizationId],
    );
    return mapScheduledWorkflow({ ...row.rows[0]! });
  });
}

export async function updateScheduledWorkflow(
  auth: AuthContext,
  scheduleId: string,
  input: UpdateScheduledWorkflowInput,
  meta: { ip?: string; requestId?: string },
): Promise<ScheduledWorkflow> {
  if (input.cronExpression !== undefined) {
    await validateCronExpression(input.cronExpression);
  }

  return withTransaction(async (client) => {
    const assignments: string[] = [];
    const values: unknown[] = [auth.organizationId, scheduleId];
    let parameter = 3;

    if (input.cronExpression !== undefined) {
      assignments.push(`cron_expression = $${parameter}`);
      values.push(input.cronExpression);
      parameter += 1;
    }
    if (input.enabled !== undefined) {
      assignments.push(`enabled = $${parameter}`);
      values.push(input.enabled);
      parameter += 1;
    }

    if (assignments.length === 0) {
      throw conflict('Provide at least one field to update.');
    }

    const updated = await client.query<ScheduledWorkflowRow>(
      `UPDATE scheduled_workflows
       SET ${assignments.join(', ')}, updated_at = now()
       WHERE organization_id = $1 AND id = $2
       RETURNING id, workflow_id AS "workflowId", cron_expression AS "cronExpression",
                next_run_at AS "nextRunAt", enabled, created_at AS "createdAt",
                updated_at AS "updatedAt"`,
      values,
    );
    if (!updated.rows[0]) {
      const exists = await client.query(
        'SELECT 1 FROM scheduled_workflows WHERE organization_id = $1 AND id = $2',
        [auth.organizationId, scheduleId],
      );
      if (!exists.rowCount) throw notFound('Scheduled workflow not found.');
      throw new AppError(409, 'VERSION_CONFLICT', 'The schedule was modified by someone else.');
    }
    if (!updated.rows[0]) {
      const exists = await client.query(
        'SELECT 1 FROM scheduled_workflows WHERE organization_id = $1 AND id = $2',
        [auth.organizationId, scheduleId],
      );
      if (!exists.rowCount) throw notFound('Scheduled workflow not found.');
      throw new AppError(409, 'VERSION_CONFLICT', 'The schedule was modified by someone else.');
    }

    // Single joined lookup for the workflow name (avoids N+1).
    const named = await client.query<ScheduledWorkflowRow & { workflowName: string }>(
      `SELECT s.id, s.workflow_id AS "workflowId", w.name AS "workflowName",
              s.cron_expression AS "cronExpression", s.next_run_at AS "nextRunAt",
              s.enabled, s.created_at AS "createdAt", s.updated_at AS "updatedAt"
       FROM scheduled_workflows s
       JOIN workflows w ON w.id = s.workflow_id AND w.organization_id = s.organization_id
       WHERE s.id = $1 AND s.organization_id = $2`,
      [scheduleId, auth.organizationId],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'scheduled_workflow.updated',
      resourceType: 'scheduled_workflow',
      resourceId: scheduleId,
      metadata: { fields: Object.keys(input) },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapScheduledWorkflow({ ...named.rows[0]! });
  });
}

export async function deleteScheduledWorkflow(
  auth: AuthContext,
  scheduleId: string,
  meta: { ip?: string; requestId?: string },
): Promise<void> {
  await withTransaction(async (client) => {
    const result = await client.query<{ workflowId: string }>(
      `DELETE FROM scheduled_workflows
       WHERE organization_id = $1 AND id = $2
       RETURNING workflow_id`,
      [auth.organizationId, scheduleId],
    );
    if (!result.rows[0]) throw notFound('Scheduled workflow not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'scheduled_workflow.deleted',
      resourceType: 'scheduled_workflow',
      resourceId: scheduleId,
      metadata: { workflowId: result.rows[0].workflowId },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });
  });
}

export async function listDueScheduledWorkflows(
  auth: AuthContext,
): Promise<{ scheduleId: string; workflowId: string }[]> {
  const result = await query<{ scheduleId: string; workflowId: string }>(
    `SELECT id AS "scheduleId", workflow_id AS "workflowId"
     FROM scheduled_workflows
     WHERE organization_id = $1 AND enabled = true
       AND next_run_at <= now()
     ORDER BY next_run_at ASC`,
    [auth.organizationId],
  );
  return result.rows;
}

export async function updateNextRunAt(
  scheduleId: string,
  nextRunAt: Date,
): Promise<void> {
  await query(
    `UPDATE scheduled_workflows
     SET next_run_at = $1, updated_at = now()
     WHERE id = $2`,
    [nextRunAt, scheduleId],
  );
}
