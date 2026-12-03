import type { PoolClient } from 'pg';
import type {
  CreateModelProviderInput,
  ModelProvider,
  ModelProviderListQuery,
  UpdateModelProviderInput,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';

interface ProviderRow {
  id: string;
  name: string;
  slug: string;
  kind: string;
  baseUrl: string | null;
  credentialRef: string | null;
  config: Record<string, unknown>;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PROVIDER_SELECT = `
  SELECT id, name, slug, kind, base_url AS "baseUrl", credential_ref AS "credentialRef",
         config, enabled, created_at AS "createdAt", updated_at AS "updatedAt"
  FROM model_providers
`;

function mapProvider(row: ProviderRow): ModelProvider {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    kind: row.kind as ModelProvider['kind'],
    baseUrl: row.baseUrl,
    credentialRef: row.credentialRef,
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
  return base || `provider-${Math.random().toString(36).slice(2, 6)}`;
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
      'SELECT 1 FROM model_providers WHERE organization_id = $1 AND slug = $2',
      [organizationId, candidate],
    );
    if (!exists.rowCount) return candidate;
  }
  throw conflict('Could not allocate a unique provider slug. Rename the provider.');
}

export async function listModelProviders(
  auth: AuthContext,
  input: ModelProviderListQuery,
): Promise<ModelProvider[]> {
  const filters: string[] = ['organization_id = $1'];
  const values: unknown[] = [auth.organizationId];
  let parameter = 2;

  if (input.enabled !== undefined) {
    filters.push(`enabled = $${parameter}`);
    values.push(input.enabled);
    parameter += 1;
  }
  if (input.kind !== undefined) {
    filters.push(`kind = $${parameter}`);
    values.push(input.kind);
    parameter += 1;
  }

  const result = await query<ProviderRow>(
    `${PROVIDER_SELECT} WHERE ${filters.join(' AND ')} ORDER BY name ASC, id ASC`,
    values,
  );
  return result.rows.map(mapProvider);
}

export async function getModelProvider(
  auth: AuthContext,
  providerId: string,
): Promise<ModelProvider> {
  const result = await query<ProviderRow>(
    `${PROVIDER_SELECT} WHERE organization_id = $1 AND id = $2`,
    [auth.organizationId, providerId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Model provider not found.');
  return mapProvider(row);
}

export async function createModelProvider(
  auth: AuthContext,
  input: CreateModelProviderInput,
  meta: { ip?: string; requestId?: string },
): Promise<ModelProvider> {
  return withTransaction(async (client) => {
    const existing = await client.query<{ id: string }>(
      'SELECT id FROM model_providers WHERE organization_id = $1 AND name = $2',
      [auth.organizationId, input.name],
    );
    if (existing.rows[0]) {
      throw conflict('A model provider with this name already exists.');
    }
    const slug = await chooseSlug(client, auth.organizationId, input.name);
    const created = await client.query<ProviderRow & { id: string }>(
      `INSERT INTO model_providers
         (organization_id, name, slug, kind, base_url, credential_ref, config, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
       RETURNING id, name, slug, kind, base_url AS "baseUrl", credential_ref AS "credentialRef",
                config, enabled, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        auth.organizationId,
        input.name,
        slug,
        input.kind,
        input.baseUrl ?? null,
        input.credentialRef ?? null,
        JSON.stringify(input.config),
        input.enabled,
      ],
    );
    const provider = mapProvider(created.rows[0]!);

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'model_provider.created',
      resourceType: 'model_provider',
      resourceId: provider.id,
      metadata: { name: input.name, kind: input.kind, enabled: input.enabled },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return provider;
  });
}

export async function updateModelProvider(
  auth: AuthContext,
  providerId: string,
  input: UpdateModelProviderInput,
  meta: { ip?: string; requestId?: string },
): Promise<ModelProvider> {
  return withTransaction(async (client) => {
    const assignments: string[] = [];
    const values: unknown[] = [auth.organizationId, providerId];
    let parameter = 3;

    const add = (column: string, value: unknown): void => {
      assignments.push(`${column} = $${parameter}`);
      values.push(value);
      parameter += 1;
    };

    if (input.name !== undefined) add('name', input.name);
    if (input.kind !== undefined) add('kind', input.kind);
    if (input.baseUrl !== undefined) add('base_url', input.baseUrl);
    if (input.credentialRef !== undefined) add('credential_ref', input.credentialRef);
    if (input.config !== undefined) add('config', JSON.stringify(input.config));
    if (input.enabled !== undefined) add('enabled', input.enabled);

    if (assignments.length === 0) {
      throw conflict('Provide at least one field to update.');
    }

    const updated = await client.query<ProviderRow & { id: string }>(
      `UPDATE model_providers
       SET ${assignments.join(', ')}, updated_at = now()
       WHERE organization_id = $1 AND id = $2
       RETURNING id, name, slug, kind, base_url AS "baseUrl", credential_ref AS "credentialRef",
                config, enabled, created_at AS "createdAt", updated_at AS "updatedAt"`,
      values,
    );
    if (!updated.rows[0]) {
      const exists = await client.query(
        'SELECT 1 FROM model_providers WHERE organization_id = $1 AND id = $2',
        [auth.organizationId, providerId],
      );
      if (!exists.rowCount) throw notFound('Model provider not found.');
      throw new AppError(409, 'VERSION_CONFLICT', 'The provider was modified by someone else.');
    }
    const provider = mapProvider(updated.rows[0]!);

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'model_provider.updated',
      resourceType: 'model_provider',
      resourceId: provider.id,
      metadata: { fields: Object.keys(input) },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return provider;
  });
}

export async function deleteModelProvider(
  auth: AuthContext,
  providerId: string,
  meta: { ip?: string; requestId?: string },
): Promise<void> {
  await withTransaction(async (client) => {
    const agentCount = await client.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM agents WHERE organization_id = $1 AND provider_id = $2',
      [auth.organizationId, providerId],
    );
    if (Number(agentCount.rows[0]?.count ?? 0) > 0) {
      throw conflict('Cannot delete a provider that is referenced by one or more agents.');
    }

    const result = await client.query<{ name: string }>(
      `DELETE FROM model_providers
       WHERE organization_id = $1 AND id = $2
       RETURNING name`,
      [auth.organizationId, providerId],
    );
    if (!result.rows[0]) throw notFound('Model provider not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'model_provider.deleted',
      resourceType: 'model_provider',
      resourceId: providerId,
      metadata: { name: result.rows[0].name },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });
  });
}
