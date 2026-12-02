import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import type {
  CreateWorkflowInput,
  PageMeta,
  StartWorkflowRunInput,
  UpdateWorkflowInput,
  Workflow,
  WorkflowRun,
  WorkflowRunDetail,
  WorkflowStep,
  WorkflowStepRun,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { performAgentRun } from '../runs/run.service.js';

interface WorkflowRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: Workflow['status'];
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

interface StepRow {
  id: string;
  workflowId: string;
  position: number;
  name: string;
  type: WorkflowStep['type'];
  config: WorkflowStep['config'];
}

interface RunRow {
  id: string;
  workflowId: string;
  workflowName: string;
  status: WorkflowRun['status'];
  input: WorkflowRun['input'];
  output: WorkflowRun['output'];
  errorMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

const WORKFLOW_SELECT = `
  SELECT id, name, slug, description, status, version,
         created_at AS "createdAt", updated_at AS "updatedAt"
  FROM workflows
`;

const RUN_SELECT = `
  SELECT r.id, r.workflow_id AS "workflowId", w.name AS "workflowName", r.status,
         r.input, r.output, r.error_message AS "errorMessage", r.created_at AS "createdAt",
         r.started_at AS "startedAt", r.finished_at AS "finishedAt"
  FROM workflow_runs r
  JOIN workflows w ON w.id = r.workflow_id AND w.organization_id = r.organization_id
`;

function mapWorkflow(row: WorkflowRow, steps: WorkflowStep[]): Workflow {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    status: row.status,
    version: row.version,
    steps,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

function mapStep(row: StepRow): WorkflowStep {
  return {
    id: row.id,
    position: row.position,
    name: row.name,
    type: row.type,
    config: row.config ?? {},
  };
}

function mapRun(row: RunRow): WorkflowRun {
  return {
    id: row.id,
    workflowId: row.workflowId,
    workflowName: row.workflowName,
    status: row.status,
    input: row.input ?? {},
    output: row.output,
    errorMessage: row.errorMessage,
    createdAt: new Date(row.createdAt).toISOString(),
    startedAt: row.startedAt ? new Date(row.startedAt).toISOString() : null,
    finishedAt: row.finishedAt ? new Date(row.finishedAt).toISOString() : null,
  };
}

function slugify(value: string): string {
  const base = value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  if (base.length >= 3) return base;
  return `${base || 'workflow'}-${randomBytes(2).toString('hex')}`;
}

async function chooseSlug(
  client: PoolClient,
  organizationId: string,
  name: string,
): Promise<string> {
  const base = slugify(name);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const exists = await client.query(
      'SELECT 1 FROM workflows WHERE organization_id = $1 AND slug = $2',
      [organizationId, candidate],
    );
    if (!exists.rowCount) return candidate;
  }
  throw conflict('Could not allocate a unique workflow slug. Rename the workflow.');
}

async function loadSteps(db: Db, organizationId: string, workflowId: string): Promise<WorkflowStep[]> {
  const result = await db.query<StepRow>(
    `SELECT id, workflow_id AS "workflowId", position, name, type, config
     FROM workflow_steps
     WHERE organization_id = $1 AND workflow_id = $2
     ORDER BY position ASC`,
    [organizationId, workflowId],
  );
  return result.rows.map(mapStep);
}

async function findWorkflow(
  db: Db,
  organizationId: string,
  workflowId: string,
): Promise<Workflow> {
  const result = await db.query<WorkflowRow>(
    `${WORKFLOW_SELECT} WHERE organization_id = $1 AND id = $2`,
    [organizationId, workflowId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Workflow not found.');
  return mapWorkflow(row, await loadSteps(db, organizationId, workflowId));
}

export async function listWorkflows(auth: AuthContext): Promise<Workflow[]> {
  const workflows = await query<WorkflowRow>(
    `${WORKFLOW_SELECT} WHERE organization_id = $1 ORDER BY updated_at DESC, id ASC`,
    [auth.organizationId],
  );
  const steps = await query<StepRow>(
    `SELECT id, workflow_id AS "workflowId", position, name, type, config
     FROM workflow_steps
     WHERE organization_id = $1
     ORDER BY workflow_id ASC, position ASC`,
    [auth.organizationId],
  );
  const byWorkflow = new Map<string, WorkflowStep[]>();
  for (const step of steps.rows) {
    const list = byWorkflow.get(step.workflowId) ?? [];
    list.push(mapStep(step));
    byWorkflow.set(step.workflowId, list);
  }
  return workflows.rows.map((row) => mapWorkflow(row, byWorkflow.get(row.id) ?? []));
}

export async function getWorkflow(auth: AuthContext, workflowId: string): Promise<Workflow> {
  return findWorkflow({ query } as unknown as Db, auth.organizationId, workflowId);
}

export async function createWorkflow(
  auth: AuthContext,
  input: CreateWorkflowInput,
  meta: { ip?: string; requestId?: string },
): Promise<Workflow> {
  try {
    return await withTransaction(async (client) => {
      const slug = await chooseSlug(client, auth.organizationId, input.name);
      const created = await client.query<{ id: string }>(
        `INSERT INTO workflows (organization_id, name, slug, description, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [auth.organizationId, input.name, slug, input.description, input.status, auth.userId],
      );
      const workflowId = created.rows[0]!.id;
      await insertSteps(client, auth, workflowId, input.steps);
      await recordAudit(client, {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'workflow.created',
        resourceType: 'workflow',
        resourceId: workflowId,
        metadata: { name: input.name, steps: input.steps.length },
        ...(meta.ip ? { ip: meta.ip } : {}),
        ...(meta.requestId ? { requestId: meta.requestId } : {}),
      });
      return findWorkflow(client, auth.organizationId, workflowId);
    });
  } catch (error) {
    if (isUniqueViolation(error, 'workflows_organization_id_slug_key')) {
      throw conflict('A workflow with this name already exists.');
    }
    throw error;
  }
}

async function insertSteps(
  client: PoolClient,
  auth: AuthContext,
  workflowId: string,
  steps: CreateWorkflowInput['steps'],
): Promise<void> {
  for (const [position, step] of steps.entries()) {
    await client.query(
      `INSERT INTO workflow_steps (organization_id, workflow_id, position, name, type, config)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        auth.organizationId,
        workflowId,
        position,
        step.name,
        step.type,
        JSON.stringify(step.config),
      ],
    );
  }
}

export async function updateWorkflow(
  auth: AuthContext,
  workflowId: string,
  input: UpdateWorkflowInput,
  meta: { ip?: string; requestId?: string },
): Promise<Workflow> {
  return withTransaction(async (client) => {
    const runCount = await client.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM workflow_runs WHERE organization_id = $1 AND workflow_id = $2',
      [auth.organizationId, workflowId],
    );
    const hasRuns = Number(runCount.rows[0]?.count ?? 0) > 0;
    if (input.steps && hasRuns) {
      throw conflict(
        'Workflow steps cannot be changed after a run exists. Archive this workflow and create a new one.',
      );
    }

    const assignments: string[] = [];
    const values: unknown[] = [auth.organizationId, workflowId, input.version];
    let parameter = 4;

    const add = (column: string, value: unknown): void => {
      assignments.push(`${column} = $${parameter}`);
      values.push(value);
      parameter += 1;
    };
    if (input.name !== undefined) add('name', input.name);
    if (input.description !== undefined) add('description', input.description);
    if (input.status !== undefined) add('status', input.status);

    if (assignments.length === 0 && !input.steps) {
      throw conflict('Provide at least one field to update.');
    }

    const updated = await client.query<{ id: string }>(
      `UPDATE workflows
       SET ${[...assignments, 'version = version + 1'].join(', ')}, updated_at = now()
       WHERE organization_id = $1 AND id = $2 AND version = $3
       RETURNING id`,
      values,
    );
    if (!updated.rows[0]) {
      const exists = await client.query('SELECT 1 FROM workflows WHERE organization_id = $1 AND id = $2', [
        auth.organizationId,
        workflowId,
      ]);
      if (!exists.rowCount) throw notFound('Workflow not found.');
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'The workflow was modified by someone else. Reload and try again.',
      );
    }

    if (input.steps) {
      await client.query(
        'DELETE FROM workflow_steps WHERE organization_id = $1 AND workflow_id = $2',
        [auth.organizationId, workflowId],
      );
      await insertSteps(client, auth, workflowId, input.steps);
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'workflow.updated',
      resourceType: 'workflow',
      resourceId: workflowId,
      metadata: { fields: Object.keys(input) },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return findWorkflow(client, auth.organizationId, workflowId);
  });
}

export async function startWorkflowRun(
  auth: AuthContext,
  workflowId: string,
  input: StartWorkflowRunInput,
  meta: { ip?: string; requestId?: string },
): Promise<WorkflowRunDetail> {
  return withTransaction(async (client) => {
    const workflow = await findWorkflow(client, auth.organizationId, workflowId);
    if (workflow.status !== 'active') {
      throw new AppError(
        409,
        'WORKFLOW_NOT_ACTIVE',
        'Activate the workflow before starting a run.',
      );
    }
    if (workflow.steps.length === 0) {
      throw new AppError(409, 'WORKFLOW_EMPTY', 'The workflow has no steps to execute.');
    }

    await validateStepTargets(client, auth.organizationId, workflow.steps);

    const created = await client.query<{ id: string }>(
      `INSERT INTO workflow_runs
         (organization_id, workflow_id, status, input, created_by, started_at)
       VALUES ($1, $2, 'running', $3, $4, now())
       RETURNING id`,
      [auth.organizationId, workflowId, JSON.stringify({ message: input.message }), auth.userId],
    );
    const workflowRunId = created.rows[0]!.id;
    const outputs: string[] = [];

    for (const step of workflow.steps) {
      const stepRun = await client.query<{ id: string }>(
        `INSERT INTO step_runs
           (organization_id, workflow_run_id, workflow_step_id, status, input, started_at)
         VALUES ($1, $2, $3, 'running', $4, now())
         RETURNING id`,
        [
          auth.organizationId,
          workflowRunId,
          step.id,
          JSON.stringify({ message: input.message, step: step.name }),
        ],
      );
      const stepRunId = stepRun.rows[0]!.id;

      if (step.type === 'agent' && step.config.agentId) {
        const detail = await performAgentRun(
          client,
          auth,
          step.config.agentId,
          { message: input.message, variables: {} },
          {
            source: 'workflow',
            workflowRunId,
            ...(meta.requestId ? { meta: { requestId: meta.requestId } } : {}),
          },
        );
        const text = detail.run.output?.text ?? '';
        outputs.push(`${step.name}: ${text}`);
        await completeStep(client, auth.organizationId, stepRunId, {
          agentRunId: detail.run.id,
          text,
          citations: detail.run.output?.citations ?? [],
          simulated: true,
        });
        continue;
      }

      if (step.type === 'tool' && step.config.toolId) {
        const tool = await client.query<{ name: string; kind: string }>(
          `SELECT name, kind FROM tools
           WHERE organization_id = $1 AND id = $2 AND enabled = true`,
          [auth.organizationId, step.config.toolId],
        );
        const target = tool.rows[0];
        if (!target) {
          throw new AppError(409, 'TOOL_UNAVAILABLE', `Tool for step "${step.name}" is unavailable.`);
        }
        const text = `Simulated ${target.kind} tool call to ${target.name}. External tool execution is disabled in this release.`;
        outputs.push(`${step.name}: ${text}`);
        await completeStep(client, auth.organizationId, stepRunId, {
          toolId: step.config.toolId,
          text,
          simulated: true,
        });
        continue;
      }

      if (step.type === 'approval') {
        await client.query(
          `UPDATE step_runs
           SET status = 'waiting_approval', output = $3
           WHERE organization_id = $1 AND id = $2`,
          [
            auth.organizationId,
            stepRunId,
            JSON.stringify({ title: step.config.title ?? step.name, simulated: false }),
          ],
        );
        await client.query(
          `INSERT INTO approvals
             (organization_id, workflow_run_id, step_run_id, status, title, description,
              request_payload, requested_by)
           VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7)`,
          [
            auth.organizationId,
            workflowRunId,
            stepRunId,
            (step.config.title ?? step.name).slice(0, 200),
            (step.config.description ?? '').slice(0, 1000),
            JSON.stringify({ workflowId, message: input.message }),
            auth.userId,
          ],
        );
        await client.query(
          `UPDATE workflow_runs
           SET status = 'waiting_approval', output = $3
           WHERE organization_id = $1 AND id = $2`,
          [
            auth.organizationId,
            workflowRunId,
            JSON.stringify({ summary: outputs.join('\n\n'), awaitingApproval: step.name }),
          ],
        );
        await recordAudit(client, {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'workflow.run.waiting_approval',
          resourceType: 'workflow_run',
          resourceId: workflowRunId,
          metadata: { workflowId, step: step.name },
          ...(meta.ip ? { ip: meta.ip } : {}),
          ...(meta.requestId ? { requestId: meta.requestId } : {}),
        });
        return findWorkflowRun(client, auth.organizationId, workflowRunId);
      }

      throw new AppError(
        409,
        'STEP_UNSUPPORTED',
        `Step "${step.name}" is missing a valid agent or tool target.`,
      );
    }

    await client.query(
      `UPDATE workflow_runs
       SET status = 'succeeded', output = $3, finished_at = now(), updated_at = now()
       WHERE organization_id = $1 AND id = $2`,
      [
        auth.organizationId,
        workflowRunId,
        JSON.stringify({ summary: outputs.join('\n\n'), simulated: true }),
      ],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'workflow.run.succeeded',
      resourceType: 'workflow_run',
      resourceId: workflowRunId,
      metadata: { workflowId, steps: workflow.steps.length, simulated: true },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return findWorkflowRun(client, auth.organizationId, workflowRunId);
  });
}

async function validateStepTargets(
  client: PoolClient,
  organizationId: string,
  steps: WorkflowStep[],
): Promise<void> {
  for (const step of steps) {
    if (step.type === 'agent') {
      if (!step.config.agentId) {
        throw new AppError(409, 'STEP_INVALID', `Step "${step.name}" has no agent configured.`);
      }
      const agent = await client.query<{ status: string }>(
        'SELECT status FROM agents WHERE organization_id = $1 AND id = $2',
        [organizationId, step.config.agentId],
      );
      if (!agent.rows[0]) {
        throw new AppError(409, 'STEP_TARGET_MISSING', `Agent for step "${step.name}" was not found.`);
      }
      if (agent.rows[0].status === 'archived') {
        throw new AppError(409, 'AGENT_ARCHIVED', `Agent for step "${step.name}" is archived.`);
      }
    }
    if (step.type === 'tool') {
      if (!step.config.toolId) {
        throw new AppError(409, 'STEP_INVALID', `Step "${step.name}" has no tool configured.`);
      }
      const tool = await client.query<{ enabled: boolean }>(
        'SELECT enabled FROM tools WHERE organization_id = $1 AND id = $2',
        [organizationId, step.config.toolId],
      );
      if (!tool.rows[0] || !tool.rows[0].enabled) {
        throw new AppError(409, 'STEP_TARGET_MISSING', `Tool for step "${step.name}" is unavailable.`);
      }
    }
    if (step.type === 'approval' && !step.config.title && !step.name) {
      throw new AppError(409, 'STEP_INVALID', `Step "${step.name}" is missing an approval title.`);
    }
  }
}

async function completeStep(
  client: PoolClient,
  organizationId: string,
  stepRunId: string,
  output: Record<string, unknown>,
): Promise<void> {
  await client.query(
    `UPDATE step_runs
     SET status = 'succeeded', output = $3, finished_at = now()
     WHERE organization_id = $1 AND id = $2`,
    [organizationId, stepRunId, JSON.stringify(output)],
  );
}

export async function listWorkflowRuns(
  auth: AuthContext,
  input: { page: number; pageSize: number; workflowId?: string | undefined },
): Promise<{ runs: WorkflowRun[]; pagination: PageMeta }> {
  const offset = (input.page - 1) * input.pageSize;
  const filter = `r.organization_id = $1 AND ($2::uuid IS NULL OR r.workflow_id = $2)`;
  const [list, count] = await Promise.all([
    query<RunRow>(
      `${RUN_SELECT}
       WHERE ${filter}
       ORDER BY r.created_at DESC, r.id ASC
       LIMIT $3 OFFSET $4`,
      [auth.organizationId, input.workflowId ?? null, input.pageSize, offset],
    ),
    query<{ count: string }>(
      `SELECT count(*)::text AS count FROM workflow_runs r WHERE ${filter}`,
      [auth.organizationId, input.workflowId ?? null],
    ),
  ]);
  const total = Number(count.rows[0]?.count ?? 0);
  return {
    runs: list.rows.map(mapRun),
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / input.pageSize)),
    },
  };
}

async function findWorkflowRun(
  db: Db,
  organizationId: string,
  runId: string,
): Promise<WorkflowRunDetail> {
  const runResult = await db.query<RunRow>(
    `${RUN_SELECT} WHERE r.organization_id = $1 AND r.id = $2`,
    [organizationId, runId],
  );
  const row = runResult.rows[0];
  if (!row) throw notFound('Workflow run not found.');

  const steps = await db.query<{
    id: string;
    workflowStepId: string;
    name: string;
    type: string;
    status: WorkflowStepRun['status'];
    position: number;
    output: Record<string, unknown> | null;
    errorMessage: string | null;
    startedAt: Date | null;
    finishedAt: Date | null;
  }>(
    `SELECT sr.id, sr.workflow_step_id AS "workflowStepId", ws.name, ws.type, sr.status,
            ws.position, sr.output, sr.error_message AS "errorMessage",
            sr.started_at AS "startedAt", sr.finished_at AS "finishedAt"
     FROM step_runs sr
     JOIN workflow_steps ws ON ws.id = sr.workflow_step_id AND ws.organization_id = sr.organization_id
     WHERE sr.organization_id = $1 AND sr.workflow_run_id = $2
     ORDER BY ws.position ASC, sr.attempt ASC`,
    [organizationId, runId],
  );

  const agentRuns = await db.query<{ id: string }>(
    'SELECT id FROM agent_runs WHERE organization_id = $1 AND workflow_run_id = $2',
    [organizationId, runId],
  );

  return {
    run: mapRun(row),
    steps: steps.rows.map(
      (step): WorkflowStepRun => ({
        id: step.id,
        workflowStepId: step.workflowStepId,
        name: step.name,
        type: step.type,
        status: step.status,
        position: step.position,
        output: step.output,
        errorMessage: step.errorMessage,
        startedAt: step.startedAt ? new Date(step.startedAt).toISOString() : null,
        finishedAt: step.finishedAt ? new Date(step.finishedAt).toISOString() : null,
      }),
    ),
    agentRunIds: agentRuns.rows.map((run) => run.id),
  };
}

export async function getWorkflowRun(
  auth: AuthContext,
  runId: string,
): Promise<WorkflowRunDetail> {
  return findWorkflowRun({ query } as unknown as Db, auth.organizationId, runId);
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505' &&
    'constraint' in error &&
    (error as { constraint?: string }).constraint === constraint
  );
}
