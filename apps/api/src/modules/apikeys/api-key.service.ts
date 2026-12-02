import { createHash, randomBytes } from 'node:crypto';
import type {
  ApiKey,
  ApiKeyScope,
  CreateApiKeyInput,
  CreatedApiKey,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { conflict, notFound } from '../../lib/errors.js';

interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiKeyScope[];
  expiresAt: Date | null;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

const KEY_SELECT = `
  SELECT id, name, prefix, scopes, expires_at AS "expiresAt", revoked_at AS "revokedAt",
         last_used_at AS "lastUsedAt", created_at AS "createdAt"
  FROM api_keys
`;

function mapKey(row: ApiKeyRow): ApiKey {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes ?? [],
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null,
    lastUsedAt: row.lastUsedAt ? new Date(row.lastUsedAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export async function createApiKey(
  auth: AuthContext,
  input: CreateApiKeyInput,
  meta: { ip?: string; requestId?: string },
): Promise<CreatedApiKey> {
  const prefix = randomBytes(6).toString('hex');
  const secret = randomBytes(24).toString('hex');
  const key = `ask_${prefix}_${secret}`;
  const expiresAt = input.expiresInDays
    ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  try {
    return await withTransaction(async (client) => {
      const result = await client.query<ApiKeyRow>(
        `INSERT INTO api_keys (organization_id, name, prefix, key_hash, scopes, created_by, expires_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
         RETURNING id, name, prefix, scopes, expires_at AS "expiresAt", revoked_at AS "revokedAt",
                   last_used_at AS "lastUsedAt", created_at AS "createdAt"`,
        [
          auth.organizationId,
          input.name,
          prefix,
          hashKey(key),
          JSON.stringify(input.scopes),
          auth.userId,
          expiresAt,
        ],
      );

      await recordAudit(client, {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'api_key.created',
        resourceType: 'api_key',
        resourceId: result.rows[0]!.id,
        metadata: { name: input.name, scopes: input.scopes },
        ...(meta.ip ? { ip: meta.ip } : {}),
        ...(meta.requestId ? { requestId: meta.requestId } : {}),
      });

      // The plaintext key is returned exactly once and never persisted.
      return { ...mapKey(result.rows[0]!), key };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw conflict('Could not allocate a unique API key. Try again.');
    }
    throw error;
  }
}

export async function listApiKeys(auth: AuthContext): Promise<ApiKey[]> {
  const result = await query<ApiKeyRow>(
    `${KEY_SELECT} WHERE organization_id = $1 ORDER BY created_at DESC, id ASC`,
    [auth.organizationId],
  );
  return result.rows.map(mapKey);
}

export async function revokeApiKey(
  auth: AuthContext,
  apiKeyId: string,
  meta: { ip?: string; requestId?: string },
): Promise<ApiKey> {
  return withTransaction(async (client) => {
    const result = await client.query<ApiKeyRow>(
      `UPDATE api_keys
       SET revoked_at = now(), updated_at = now()
       WHERE organization_id = $1 AND id = $2 AND revoked_at IS NULL
       RETURNING id, name, prefix, scopes, expires_at AS "expiresAt", revoked_at AS "revokedAt",
                 last_used_at AS "lastUsedAt", created_at AS "createdAt"`,
      [auth.organizationId, apiKeyId],
    );
    const row = result.rows[0];
    if (!row) {
      const exists = await client.query(
        'SELECT 1 FROM api_keys WHERE organization_id = $1 AND id = $2',
        [auth.organizationId, apiKeyId],
      );
      if (!exists.rowCount) throw notFound('API key not found.');
      throw conflict('This API key has already been revoked.');
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'api_key.revoked',
      resourceType: 'api_key',
      resourceId: apiKeyId,
      metadata: { name: row.name },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapKey(row);
  });
}

export interface ApiKeyPrincipal {
  organizationId: string;
  userId: string | null;
  scopes: ApiKeyScope[];
  apiKeyId: string;
}

// Resolve a presented plaintext key to a principal. Returns null for any invalid,
// revoked or expired key so callers can fall through to unauthenticated handling.
export async function resolveApiKey(
  db: Db,
  presented: string,
): Promise<ApiKeyPrincipal | null> {
  const result = await db.query<ApiKeyRow & { organizationId: string; createdBy: string | null }>(
    `SELECT id, name, prefix, scopes, expires_at AS "expiresAt", revoked_at AS "revokedAt",
            last_used_at AS "lastUsedAt", created_at AS "createdAt",
            organization_id AS "organizationId", created_by AS "createdBy"
     FROM api_keys
     WHERE key_hash = $1`,
    [hashKey(presented)],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (row.revokedAt) return null;
  if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) return null;

  await db.query('UPDATE api_keys SET last_used_at = now() WHERE id = $1', [row.id]);

  return {
    organizationId: row.organizationId,
    userId: row.createdBy,
    scopes: row.scopes ?? [],
    apiKeyId: row.id,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === '23505'
  );
}