import type { PoolClient } from 'pg';
import type {
  ExecuteToolInput,
  Tool,
  ToolExecutionResult,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import { withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, notFound } from '../../lib/errors.js';
import { decryptSecret } from '../../lib/secret-box.js';

interface ToolRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  kind: string;
  endpointUrl: string | null;
  config: Record<string, unknown>;
  enabled: boolean;
  secretRef: string | null;
  createdAt: Date;
  updatedAt: Date;
}

async function findToolWithSecret(
  client: PoolClient,
  organizationId: string,
  toolId: string,
): Promise<ToolRow> {
  const result = await client.query<ToolRow>(
    `SELECT id, name, slug, description, kind, endpoint_url AS "endpointUrl",
            config, enabled, secret_ref AS "secretRef",
            created_at AS "createdAt", updated_at AS "updatedAt"
     FROM tools
     WHERE organization_id = $1 AND id = $2`,
    [organizationId, toolId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Tool not found.');
  return row;
}

export async function executeTool(
  auth: AuthContext,
  toolId: string,
  input: ExecuteToolInput,
  meta: { ip?: string; requestId?: string },
): Promise<ToolExecutionResult> {
  const startedAt = new Date();
  return withTransaction(async (client) => {
    const tool = await findToolWithSecret(client, auth.organizationId, toolId);

    if (!tool.enabled) {
      throw new AppError(409, 'TOOL_DISABLED', `Tool "${tool.name}" is disabled.`);
    }
    if (tool.kind !== 'http') {
      throw new AppError(
        409,
        'TOOL_NOT_HTTP',
        `Tool "${tool.name}" is not an HTTP tool and cannot be executed directly.`,
      );
    }
    if (!tool.endpointUrl) {
      throw new AppError(
        409,
        'TOOL_NO_ENDPOINT',
        `Tool "${tool.name}" has no endpoint URL configured.`,
      );
    }

    let secret: string | undefined;
    if (tool.secretRef) {
      try {
        secret = decryptSecret(tool.secretRef);
      } catch {
        throw new AppError(500, 'TOOL_SECRET_INVALID', 'Tool secret could not be decrypted.');
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), input.timeoutSeconds * 1000);

    let response: Response;
    try {
      const headers: Record<string, string> = {
        'content-type': 'application/json',
      };
      if (secret) {
        headers['authorization'] = `Bearer ${secret}`;
      }

      response = await fetch(tool.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(input.payload),
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timeoutId);
      if ((error as { name?: string }).name === 'AbortError') {
        throw new AppError(504, 'TOOL_TIMEOUT', `Tool "${tool.name}" timed out.`);
      }
      throw new AppError(502, 'TOOL_ERROR', `Tool "${tool.name}" request failed.`);
    } finally {
      clearTimeout(timeoutId);
    }

    const finishedAt = new Date();
    const latencyMs = finishedAt.getTime() - startedAt.getTime();

    let output: Record<string, unknown> | null = null;
    let errorMessage: string | null = null;
    let status: ToolExecutionResult['status'] = 'succeeded';

    if (!response.ok) {
      status = 'failed';
      errorMessage = `HTTP ${response.status}`;
      try {
        const errorBody = await response.json();
        output = (typeof errorBody === 'object' && errorBody !== null
          ? errorBody
          : null) as Record<string, unknown> | null;
      } catch {
        output = null;
      }
    } else {
      try {
        const body = await response.json();
        output = (typeof body === 'object' && body !== null
          ? body
          : { ok: true }) as Record<string, unknown>;
      } catch {
        output = { ok: true };
      }
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'tool.executed',
      resourceType: 'tool',
      resourceId: toolId,
      metadata: {
        toolName: tool.name,
        kind: tool.kind,
        status,
        latencyMs,
        secretProvided: !!secret,
      },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return {
      toolId: tool.id,
      toolName: tool.name,
      status,
      output,
      errorMessage,
      latencyMs,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
    };
  });
}

export async function getToolWithSecret(
  auth: AuthContext,
  toolId: string,
): Promise<Tool> {
  return withTransaction(async (client) => {
    const row = await findToolWithSecret(client, auth.organizationId, toolId);
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      kind: row.kind as Tool['kind'],
      endpointUrl: row.endpointUrl,
      config: row.config ?? {},
      enabled: row.enabled,
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
    };
  });
}
