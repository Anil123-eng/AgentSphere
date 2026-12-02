import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import type {
  Agent,
  AgentListQuery,
  AgentStatus,
  CreateAgentInput,
  CreatePromptVersionInput,
  PageMeta,
  PromptVersion,
  Tool,
  UpdateAgentInput,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { conflict, notFound, AppError } from '../../lib/errors.js';
import { assessPromptInjection } from '../../lib/prompt-guard.js';

interface AgentRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: AgentStatus;
  model: string;
  providerId: string | null;
  temperature: number;
  maxOutputTokens: number;
  version: number;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  promptId: string | null;
  promptVersion: number | null;
  promptContent: string | null;
  promptVariables: Record<string, string> | null;
  promptChangeNote: string | null;
  promptCreatedBy: string | null;
  promptCreatedAt: Date | null;
}

interface PromptRow {
  id: string;
  version: number;
  content: string;
  variables: Record<string, string>;
  changeNote: string | null;
  createdBy: string | null;
  createdAt: Date;
}

const AGENT_SELECT = `
  SELECT a.id, a.name, a.slug, a.description, a.status, a.model,
         a.provider_id AS "providerId", a.temperature::float8 AS temperature,
         a.max_output_tokens AS "maxOutputTokens", a.version,
         a.created_by AS "createdBy", a.created_at AS "createdAt",
         a.updated_at AS "updatedAt",
         pv.id AS "promptId", pv.version AS "promptVersion", pv.content AS "promptContent",
         pv.variables AS "promptVariables", pv.change_note AS "promptChangeNote",
         pv.created_by AS "promptCreatedBy", pv.created_at AS "promptCreatedAt"
  FROM agents a
  LEFT JOIN agent_prompt_versions pv ON pv.id = a.current_prompt_version_id
`;

function mapPrompt(row: PromptRow): PromptVersion {
  return {
    id: row.id,
    version: row.version,
    content: row.content,
    variables: row.variables ?? {},
    changeNote: row.changeNote,
    createdBy: row.createdBy,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

function mapAgent(row: AgentRow): Agent {
  const currentPrompt =
    row.promptId && row.promptVersion !== null && row.promptContent !== null
      ? mapPrompt({
          id: row.promptId,
          version: row.promptVersion,
          content: row.promptContent,
          variables: row.promptVariables ?? {},
          changeNote: row.promptChangeNote,
          createdBy: row.promptCreatedBy,
          createdAt: row.promptCreatedAt ?? row.createdAt,
        })
      : null;

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    status: row.status,
    model: row.model,
    providerId: row.providerId,
    temperature: Number(row.temperature),
    maxOutputTokens: row.maxOutputTokens,
    version: row.version,
    currentPrompt,
    createdBy: row.createdBy,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

async function findAgent(db: Db, organizationId: string, agentId: string): Promise<Agent> {
  const result = await db.query<AgentRow>(
    `${AGENT_SELECT} WHERE a.organization_id = $1 AND a.id = $2`,
    [organizationId, agentId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Agent not found.');
  return mapAgent(row);
}

export async function listAgents(
  auth: AuthContext,
  input: AgentListQuery,
): Promise<{ agents: Agent[]; pagination: PageMeta }> {
  const offset = (input.page - 1) * input.pageSize;
  const [listResult, countResult] = await Promise.all([
    query<AgentRow>(
      `${AGENT_SELECT}
       WHERE a.organization_id = $1
         AND ($2::text IS NULL OR a.status = $2)
         AND ($3::text IS NULL OR a.name ILIKE '%' || $3 || '%')
       ORDER BY a.updated_at DESC, a.id ASC
       LIMIT $4 OFFSET $5`,
      [auth.organizationId, input.status ?? null, input.q ?? null, input.pageSize, offset],
    ),
    query<{ count: string }>(
      `SELECT count(*)::text AS count FROM agents a
       WHERE a.organization_id = $1
         AND ($2::text IS NULL OR a.status = $2)
         AND ($3::text IS NULL OR a.name ILIKE '%' || $3 || '%')`,
      [auth.organizationId, input.status ?? null, input.q ?? null],
    ),
  ]);

  const total = Number(countResult.rows[0]?.count ?? 0);
  return {
    agents: listResult.rows.map(mapAgent),
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / input.pageSize)),
    },
  };
}

export async function getAgent(auth: AuthContext, agentId: string): Promise<Agent> {
  return findAgent({ query } as unknown as Db, auth.organizationId, agentId);
}

function slugify(value: string): string {
  const base = value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 58);
  if (base.length >= 3) return base;
  return `${base || 'agent'}-${randomBytes(2).toString('hex')}`;
}

async function chooseSlug(
  client: PoolClient,
  organizationId: string,
  requested: string | undefined,
  name: string,
): Promise<string> {
  const base = requested ?? slugify(name);
  if (requested) {
    const exists = await client.query(
      'SELECT 1 FROM agents WHERE organization_id = $1 AND slug = $2',
      [organizationId, base],
    );
    if (exists.rowCount) throw conflict('An agent with this slug already exists.');
    return base;
  }

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const exists = await client.query(
      'SELECT 1 FROM agents WHERE organization_id = $1 AND slug = $2',
      [organizationId, candidate],
    );
    if (!exists.rowCount) return candidate;
  }

  throw conflict('Could not allocate a unique agent slug. Provide a slug explicitly.');
}

export async function createAgent(
  auth: AuthContext,
  input: CreateAgentInput,
  meta: { ip?: string; requestId?: string },
): Promise<Agent> {
  const injection = assessPromptInjection(input.systemPrompt);
  if (injection.detected) {
    throw new AppError(
      400,
      'PROMPT_INJECTION_DETECTED',
      'The system prompt contains disallowed instruction-override content.',
      { details: { matches: injection.matches } },
    );
  }
  try {
    return await withTransaction(async (client) => {
      const slug = await chooseSlug(client, auth.organizationId, input.slug, input.name);
      const result = await client.query<{ id: string }>(
        `INSERT INTO agents
           (organization_id, name, slug, description, status, provider_id, model,
            temperature, max_output_tokens, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          auth.organizationId,
          input.name,
          slug,
          input.description,
          input.status,
          input.providerId ?? null,
          input.model,
          input.temperature,
          input.maxOutputTokens,
          auth.userId,
        ],
      );
      const agentId = result.rows[0]!.id;

      const prompt = await client.query<{ id: string }>(
        `INSERT INTO agent_prompt_versions
           (organization_id, agent_id, version, content, variables, change_note, created_by)
         VALUES ($1, $2, 1, $3, '{}'::jsonb, 'Initial prompt', $4)
         RETURNING id`,
        [auth.organizationId, agentId, input.systemPrompt, auth.userId],
      );

      await client.query('UPDATE agents SET current_prompt_version_id = $1 WHERE id = $2', [
        prompt.rows[0]!.id,
        agentId,
      ]);

      await recordAudit(client, {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'agent.created',
        resourceType: 'agent',
        resourceId: agentId,
        metadata: { name: input.name, slug },
        ...(meta.ip ? { ip: meta.ip } : {}),
        ...(meta.requestId ? { requestId: meta.requestId } : {}),
      });

      return findAgent(client, auth.organizationId, agentId);
    });
  } catch (error) {
    if (isUniqueViolation(error, 'agents_organization_id_slug_key')) {
      throw conflict('An agent with this slug already exists.');
    }
    throw error;
  }
}

export async function updateAgent(
  auth: AuthContext,
  agentId: string,
  input: UpdateAgentInput,
  meta: { ip?: string; requestId?: string },
): Promise<Agent> {
  return withTransaction(async (client) => {
    const assignments: string[] = [];
    const values: unknown[] = [auth.organizationId, agentId, input.version];
    let parameter = 4;

    const add = (column: string, value: unknown): void => {
      assignments.push(`${column} = $${parameter}`);
      values.push(value);
      parameter += 1;
    };

    if (input.name !== undefined) add('name', input.name);
    if (input.description !== undefined) add('description', input.description);
    if (input.model !== undefined) add('model', input.model);
    if (input.providerId !== undefined) add('provider_id', input.providerId);
    if (input.temperature !== undefined) add('temperature', input.temperature);
    if (input.maxOutputTokens !== undefined) add('max_output_tokens', input.maxOutputTokens);
    if (input.status !== undefined) add('status', input.status);

    if (assignments.length === 0) {
      throw new AppError(400, 'NO_CHANGES', 'Provide at least one field to update.');
    }

    const result = await client.query<{ id: string }>(
      `UPDATE agents
       SET ${assignments.join(', ')}, version = version + 1
       WHERE organization_id = $1 AND id = $2 AND version = $3
       RETURNING id`,
      values,
    );

    if (!result.rows[0]) {
      const exists = await client.query(
        'SELECT 1 FROM agents WHERE organization_id = $1 AND id = $2',
        [auth.organizationId, agentId],
      );
      if (!exists.rowCount) throw notFound('Agent not found.');
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'This agent was changed by someone else. Reload and try again.',
        { details: { expectedVersion: input.version } },
      );
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'agent.updated',
      resourceType: 'agent',
      resourceId: agentId,
      metadata: { fields: Object.keys(input).filter((key) => key !== 'version') },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return findAgent(client, auth.organizationId, agentId);
  });
}

export async function createPromptVersion(
  auth: AuthContext,
  agentId: string,
  input: CreatePromptVersionInput,
  meta: { ip?: string; requestId?: string },
): Promise<PromptVersion> {
  const injection = assessPromptInjection(input.content);
  if (injection.detected) {
    throw new AppError(
      400,
      'PROMPT_INJECTION_DETECTED',
      'The prompt content contains disallowed instruction-override content.',
      { details: { matches: injection.matches } },
    );
  }
  return withTransaction(async (client) => {
    const agent = await client.query(
      'SELECT id FROM agents WHERE organization_id = $1 AND id = $2 FOR UPDATE',
      [auth.organizationId, agentId],
    );
    if (!agent.rowCount) throw notFound('Agent not found.');

    const next = await client.query<{ version: number }>(
      `SELECT COALESCE(max(version), 0) + 1 AS version
       FROM agent_prompt_versions WHERE agent_id = $1`,
      [agentId],
    );
    const version = next.rows[0]!.version;

    const inserted = await client.query<PromptRow>(
      `INSERT INTO agent_prompt_versions
         (organization_id, agent_id, version, content, variables, change_note, created_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       RETURNING id, version, content, variables, change_note AS "changeNote",
                 created_by AS "createdBy", created_at AS "createdAt"`,
      [
        auth.organizationId,
        agentId,
        version,
        input.content,
        JSON.stringify(input.variables),
        input.changeNote ?? null,
        auth.userId,
      ],
    );
    const prompt = inserted.rows[0]!;

    await client.query(
      'UPDATE agents SET current_prompt_version_id = $1 WHERE organization_id = $2 AND id = $3',
      [prompt.id, auth.organizationId, agentId],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'agent.prompt.created',
      resourceType: 'agent',
      resourceId: agentId,
      metadata: { promptVersion: version },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapPrompt(prompt);
  });
}

export async function listPromptVersions(
  auth: AuthContext,
  agentId: string,
): Promise<PromptVersion[]> {
  const agent = await query('SELECT 1 FROM agents WHERE organization_id = $1 AND id = $2', [
    auth.organizationId,
    agentId,
  ]);
  if (!agent.rowCount) throw notFound('Agent not found.');

  const result = await query<PromptRow>(
    `SELECT id, version, content, variables, change_note AS "changeNote",
            created_by AS "createdBy", created_at AS "createdAt"
     FROM agent_prompt_versions
     WHERE organization_id = $1 AND agent_id = $2
     ORDER BY version DESC`,
    [auth.organizationId, agentId],
  );
  return result.rows.map(mapPrompt);
}

export async function getPromptVersion(
  auth: AuthContext,
  agentId: string,
  version: number,
): Promise<PromptVersion> {
  const result = await query<PromptRow>(
    `SELECT id, version, content, variables, change_note AS "changeNote",
            created_by AS "createdBy", created_at AS "createdAt"
     FROM agent_prompt_versions
     WHERE organization_id = $1 AND agent_id = $2 AND version = $3`,
    [auth.organizationId, agentId, version],
  );
  const prompt = result.rows[0];
  if (!prompt) throw notFound('Prompt version not found.');
  return mapPrompt(prompt);
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    error instanceof Error &&
    (error as { code?: string }).code === '23505' &&
    (error as { constraint?: string }).constraint === constraint
  );
}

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

const AGENT_TOOL_SELECT = `
  SELECT t.id, t.name, t.slug, t.description, t.kind, t.endpoint_url AS "endpointUrl",
         t.config, t.enabled, t.created_at AS "createdAt", t.updated_at AS "updatedAt"
  FROM agent_tools at
  JOIN tools t ON t.id = at.tool_id AND t.organization_id = at.organization_id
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

export async function listAgentTools(auth: AuthContext, agentId: string): Promise<Tool[]> {
  const agent = await query('SELECT 1 FROM agents WHERE organization_id = $1 AND id = $2', [
    auth.organizationId,
    agentId,
  ]);
  if (!agent.rowCount) throw notFound('Agent not found.');

  const result = await query<ToolRow>(
    `${AGENT_TOOL_SELECT} WHERE at.organization_id = $1 AND at.agent_id = $2
     ORDER BY t.name ASC`,
    [auth.organizationId, agentId],
  );
  return result.rows.map(mapTool);
}

// Replace the agent's tool allowlist. Every tool id must belong to the same
// organization; otherwise the request is rejected and nothing is changed.
export async function setAgentTools(
  auth: AuthContext,
  agentId: string,
  toolIds: string[],
  meta: { ip?: string; requestId?: string },
): Promise<Tool[]> {
  const uniqueIds = [...new Set(toolIds)];
  return withTransaction(async (client) => {
    const agent = await client.query(
      'SELECT 1 FROM agents WHERE organization_id = $1 AND id = $2 FOR UPDATE',
      [auth.organizationId, agentId],
    );
    if (!agent.rowCount) throw notFound('Agent not found.');

    if (uniqueIds.length > 0) {
      const found = await client.query<{ id: string }>(
        'SELECT id FROM tools WHERE organization_id = $1 AND id = ANY($2::uuid[])',
        [auth.organizationId, uniqueIds],
      );
      if (found.rows.length !== uniqueIds.length) {
        throw new AppError(
          400,
          'TOOL_NOT_FOUND',
          'One or more tools do not exist in this organization.',
        );
      }
    }

    await client.query(
      'DELETE FROM agent_tools WHERE organization_id = $1 AND agent_id = $2',
      [auth.organizationId, agentId],
    );
    for (const toolId of uniqueIds) {
      await client.query(
        `INSERT INTO agent_tools (organization_id, agent_id, tool_id)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [auth.organizationId, agentId, toolId],
      );
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'agent.tools.updated',
      resourceType: 'agent',
      resourceId: agentId,
      metadata: { toolIds: uniqueIds },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    const result = await client.query<ToolRow>(
      `${AGENT_TOOL_SELECT} WHERE at.organization_id = $1 AND at.agent_id = $2
       ORDER BY t.name ASC`,
      [auth.organizationId, agentId],
    );
    return result.rows.map(mapTool);
  });
}

// Returns true when the tool is in the agent's allowlist.
export async function isToolAllowed(
  db: Db,
  organizationId: string,
  agentId: string,
  toolId: string,
): Promise<boolean> {
  const result = await db.query(
    'SELECT 1 FROM agent_tools WHERE organization_id = $1 AND agent_id = $2 AND tool_id = $3',
    [organizationId, agentId, toolId],
  );
  return (result.rowCount ?? 0) > 0;
}
