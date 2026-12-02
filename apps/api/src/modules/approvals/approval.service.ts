import type {
  Approval,
  ApprovalEvent,
  ApprovalListQuery,
  ApprovalStatus,
  DecideApprovalInput,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';

interface ApprovalRow {
  id: string;
  workflowRunId: string | null;
  stepRunId: string | null;
  status: ApprovalStatus;
  title: string;
  description: string;
  requestedBy: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  expiresAt: Date | null;
  decidedAt: Date | null;
  createdAt: Date;
}

interface ApprovalEventRow {
  id: string;
  approvalId: string;
  eventType: ApprovalEvent['eventType'];
  actorUserId: string | null;
  note: string | null;
  createdAt: Date;
}

const APPROVAL_SELECT = `
  SELECT id, workflow_run_id AS "workflowRunId", step_run_id AS "stepRunId", status,
         title, description, requested_by AS "requestedBy", decided_by AS "decidedBy",
         decision_note AS "decisionNote", expires_at AS "expiresAt",
         decided_at AS "decidedAt", created_at AS "createdAt"
  FROM approvals
`;

const EVENT_SELECT = `
  SELECT id, approval_id AS "approvalId", event_type AS "eventType",
         actor_user_id AS "actorUserId", note, created_at AS "createdAt"
  FROM approval_events
`;

function mapApproval(row: ApprovalRow): Approval {
  return {
    id: row.id,
    workflowRunId: row.workflowRunId,
    stepRunId: row.stepRunId,
    status: row.status,
    title: row.title,
    description: row.description,
    requestedBy: row.requestedBy,
    decidedBy: row.decidedBy,
    decisionNote: row.decisionNote,
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    decidedAt: row.decidedAt ? new Date(row.decidedAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

function mapEvent(row: ApprovalEventRow): ApprovalEvent {
  return {
    id: row.id,
    approvalId: row.approvalId,
    eventType: row.eventType,
    actorUserId: row.actorUserId,
    note: row.note,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listApprovals(
  auth: AuthContext,
  input: ApprovalListQuery,
): Promise<Approval[]> {
  const result = await query<ApprovalRow>(
    `${APPROVAL_SELECT}
     WHERE organization_id = $1 AND ($2::text IS NULL OR status = $2)
     ORDER BY created_at DESC, id ASC`,
    [auth.organizationId, input.status ?? null],
  );
  return result.rows.map(mapApproval);
}

export async function getApproval(auth: AuthContext, approvalId: string): Promise<Approval> {
  return findApproval({ query } as unknown as Db, auth.organizationId, approvalId);
}

async function findApproval(
  db: Db,
  organizationId: string,
  approvalId: string,
): Promise<Approval> {
  const result = await db.query<ApprovalRow>(
    `${APPROVAL_SELECT} WHERE organization_id = $1 AND id = $2`,
    [organizationId, approvalId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Approval not found.');
  return mapApproval(row);
}

export async function listApprovalEvents(
  auth: AuthContext,
  approvalId: string,
): Promise<ApprovalEvent[]> {
  await findApproval({ query } as unknown as Db, auth.organizationId, approvalId);
  const result = await query<ApprovalEventRow>(
    `${EVENT_SELECT} WHERE organization_id = $1 AND approval_id = $2 ORDER BY created_at ASC, id ASC`,
    [auth.organizationId, approvalId],
  );
  return result.rows.map(mapEvent);
}

export async function decideApproval(
  auth: AuthContext,
  approvalId: string,
  input: DecideApprovalInput,
  meta: { ip?: string; requestId?: string },
): Promise<Approval> {
  return withTransaction(async (client) => {
    // Lock the approval row so two concurrent decisions cannot both succeed.
    const current = await client.query<ApprovalRow>(
      `${APPROVAL_SELECT} WHERE organization_id = $1 AND id = $2 FOR UPDATE`,
      [auth.organizationId, approvalId],
    );
    const row = current.rows[0];
    if (!row) throw notFound('Approval not found.');

    if (row.status !== 'pending') {
      throw conflict(`This approval has already been ${row.status}.`);
    }
    if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
      throw new AppError(409, 'APPROVAL_EXPIRED', 'This approval has expired.');
    }

    const approved = input.decision === 'approved';

    await client.query(
      `UPDATE approvals
       SET status = $3, decided_by = $4, decision_note = $5, decided_at = now(), updated_at = now()
       WHERE organization_id = $1 AND id = $2`,
      [
        auth.organizationId,
        approvalId,
        input.decision,
        auth.userId,
        input.note ?? null,
      ],
    );

    // Append-only event log. The unique (approval_id, event_type) constraint is a
    // second line of defence against duplicate decision events.
    await client.query(
      `INSERT INTO approval_events
         (organization_id, approval_id, event_type, actor_user_id, note, metadata)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        auth.organizationId,
        approvalId,
        input.decision,
        auth.userId,
        input.note ?? null,
        JSON.stringify({ simulated: false }),
      ],
    );

    if (row.stepRunId) {
      await client.query(
        `UPDATE step_runs
         SET status = $3, finished_at = now(),
             output = jsonb_set(coalesce(output, '{}'::jsonb), '{approvalDecision}',
                                to_jsonb($4::text))
         WHERE organization_id = $1 AND id = $2`,
        [
          auth.organizationId,
          row.stepRunId,
          approved ? 'succeeded' : 'skipped',
          input.decision,
        ],
      );
    }

    if (row.workflowRunId) {
      await client.query(
        `UPDATE workflow_runs
         SET status = $3, finished_at = now(), updated_at = now(),
             output = jsonb_set(coalesce(output, '{}'::jsonb), '{approvalDecision}',
                                to_jsonb($4::text))
         WHERE organization_id = $1 AND id = $2`,
        [
          auth.organizationId,
          row.workflowRunId,
          approved ? 'succeeded' : 'cancelled',
          input.decision,
        ],
      );
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: `approval.${input.decision}`,
      resourceType: 'approval',
      resourceId: approvalId,
      metadata: {
        workflowRunId: row.workflowRunId,
        stepRunId: row.stepRunId,
        ...(input.note ? { note: input.note } : {}),
      },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return findApproval(client, auth.organizationId, approvalId);
  });
}