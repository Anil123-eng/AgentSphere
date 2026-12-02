import type { Db } from '../db/client.js';

export interface AuditEntry {
  organizationId: string | null;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string;
  requestId?: string;
}

export async function recordAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs
       (organization_id, actor_user_id, action, resource_type, resource_id, metadata, ip, request_id)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
    [
      entry.organizationId,
      entry.actorUserId,
      entry.action,
      entry.resourceType,
      entry.resourceId ?? null,
      JSON.stringify(entry.metadata ?? {}),
      entry.ip ?? null,
      entry.requestId ?? null,
    ],
  );
}
