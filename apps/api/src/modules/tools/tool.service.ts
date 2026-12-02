import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { CreateToolInput, Tool, UpdateToolInput } from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { conflict, notFound } from '../../lib/errors.js';
import { encryptSecret } from '../../lib/secret-box.js';

interface ToolRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  kind: Tool['kind'];
  endpointUrl: string | null;
  config: Record<string, unknown>;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TOOL_SELECT = `
  SELECT id, name, slug, description, kind, endpoint_url AS "endpointUrl",
         config, enabled, created_at AS "createdAt", updated_at AS "updatedAt"
  FROM tools
`;

function mapTool(row: ToolRow): Tool {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    kind: row.kind,
    endpointUrl: row.endpointUrl,
    config: row.config ?? {},
    enabled: row.enabled,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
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
  return `${base || 'tool'}-${randomBytes(2).toString('hex')}`;
}

async function chooseSlug(
  client: PoolClient,
  organizationId: string,
  requested: string | undefined,
  name: string,
): Promise<string> {
  const base = requested ?? slugify(name);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const exists = await client.query(
      'SELECT 1 FROM tools WHERE organization_id = $1 AND slug = $2',
      [organizationId, candidate],
    );
    if (!exists.rowCount) return candidate;
  }
  throw conflict('Could not allocate a unique tool slug. Provide a slug explicitly.');
}

async function findTool(db: Db, organizationId: string, toolId: string): Promise<Tool> {
  const result = await db.query<ToolRow>(
    `${TOOL_SELECT} WHERE organization_id = $1 AND id = $2`,
    [organizationId, toolId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Tool not found.');
  return mapTool(row);
}

export async function listTools(auth: AuthContext): Promise<Tool[]> {
  const result = await query<ToolRow>(
    `${TOOL_SELECT} WHERE organization_id = $1 ORDER BY name ASC`,
    [auth.organizationId],
  );
  return result.rows.map(mapTool);
}

export async function createTool(
  auth: AuthContext,
  input: CreateToolInput,
  meta: { ip?: string; requestId?: string },
): Promise<Tool> {
  try {
    return await withTransaction(async (client) => {
      const slug = await chooseSlug(client, auth.organizationId, input.slug, input.name);
      const result = await client.query<{ id: string }>(
        `INSERT INTO tools
           (organization_id, name, slug, description, kind, endpoint_url, config, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          auth.organizationId,
          input.name,
          slug,
          input.description,
          input.kind,
          input.endpointUrl ?? null,
          JSON.stringify(input.config),
          input.enabled,
        ],
      );
      const toolId = result.rows[0]!.id;

      await recordAudit(client, {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'tool.created',
        resourceType: 'tool',
        resourceId: toolId,
        metadata: { name: input.name, kind: input.kind },
        ...(meta.ip ? { ip: meta.ip } : {}),
        ...(meta.requestId ? { requestId: meta.requestId } : {}),
      });

      return findTool(client, auth.organizationId, toolId);
    });
  } catch (error) {
    if (isUniqueViolation(error, 'tools_organization_id_slug_key')) {
      throw conflict('A tool with this slug already exists.');
    }
    throw error;
  }
}

export async function updateTool(
  auth: AuthContext,
  toolId: string,
  input: UpdateToolInput,
  meta: { ip?: string; requestId?: string },
): Promise<Tool> {
  return withTransaction(async (client) => {
    const assignments: string[] = [];
    const values: unknown[] = [auth.organizationId, toolId];
    let parameter = 3;

    const add = (column: string, value: unknown): void => {
      assignments.push(`${column} = $${parameter}`);
      values.push(value);
      parameter += 1;
    };

    if (input.description !== undefined) add('description', input.description);
    if (input.endpointUrl !== undefined) add('endpoint_url', input.endpointUrl);
    if (input.config !== undefined) add('config', JSON.stringify(input.config));
    if (input.enabled !== undefined) add('enabled', input.enabled);

    if (assignments.length === 0) {
      throw conflict('Provide at least one field to update.');
    }

    const result = await client.query<{ id: string }>(
      `UPDATE tools
       SET ${assignments.join(', ')}, updated_at = now()
       WHERE organization_id = $1 AND id = $2
       RETURNING id`,
      values,
    );
    if (!result.rows[0]) throw notFound('Tool not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'tool.updated',
      resourceType: 'tool',
      resourceId: toolId,
      metadata: { fields: Object.keys(input) },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return findTool(client, auth.organizationId, toolId);
  });
}

export async function getTool(auth: AuthContext, toolId: string): Promise<Tool> {
  return findTool({ query } as unknown as Db, auth.organizationId, toolId);
}

// Store an encrypted secret reference for the tool. The plaintext is encrypted
// with AES-256-GCM and only the ciphertext envelope is persisted in secret_ref;
// it is never returned by any endpoint.
export async function setToolSecret(
  auth: AuthContext,
  toolId: string,
  value: string,
  meta: { ip?: string; requestId?: string },
): Promise<void> {
  const envelope = encryptSecret(value);
  await withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      `UPDATE tools SET secret_ref = $3, updated_at = now()
       WHERE organization_id = $1 AND id = $2 RETURNING id`,
      [auth.organizationId, toolId, envelope],
    );
    if (!result.rows[0]) throw notFound('Tool not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'tool.secret.set',
      resourceType: 'tool',
      resourceId: toolId,
      metadata: { encrypted: true },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });
  });
}

export async function clearToolSecret(
  auth: AuthContext,
  toolId: string,
  meta: { ip?: string; requestId?: string },
): Promise<void> {
  await withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      `UPDATE tools SET secret_ref = NULL, updated_at = now()
       WHERE organization_id = $1 AND id = $2 RETURNING id`,
      [auth.organizationId, toolId],
    );
    if (!result.rows[0]) throw notFound('Tool not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'tool.secret.cleared',
      resourceType: 'tool',
      resourceId: toolId,
      metadata: {},
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });
  });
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
