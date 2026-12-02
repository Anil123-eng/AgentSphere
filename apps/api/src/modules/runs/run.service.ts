import type {
  AgentRun,
  AgentRunDetail,
  AgentRunListQuery,
  PageMeta,
  ProviderCall,
  StartAgentRunInput,
  TraceEvent,
  UsageDayPoint,
  UsageLimitStatus,
  UsageSummary,
} from '@agentsphere/contracts';
import { createHash } from 'node:crypto';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { redactOutput } from '../../lib/redact.js';
import { isToolAllowed } from '../agents/agent.service.js';

interface AgentRow {
  id: string;
  name: string;
  model: string;
  status: string;
  promptVersion: number | null;
  promptContent: string | null;
}

interface RunRow {
  id: string;
  agentId: string;
  agentName: string;
  workflowRunId: string | null;
  source: 'manual' | 'workflow';
  status: AgentRun['status'];
  input: AgentRun['input'];
  output: AgentRun['output'];
  usageInputTokens: number;
  usageOutputTokens: number;
  costMicros: string;
  traceId: string;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
}

interface TraceRow {
  id: string;
  sequence: number;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: Date;
}

interface ProviderRow {
  id: string;
  provider: string;
  model: string;
  status: ProviderCall['status'];
  latencyMs: number | null;
  inputTokens: number;
  outputTokens: number;
  costMicros: string;
  createdAt: Date;
}

const RUN_SELECT = `
  SELECT r.id, r.agent_id AS "agentId", a.name AS "agentName",
         r.workflow_run_id AS "workflowRunId", r.source, r.status, r.input, r.output,
         r.usage_input_tokens AS "usageInputTokens",
         r.usage_output_tokens AS "usageOutputTokens",
         r.cost_micros::text AS "costMicros", r.trace_id AS "traceId",
         r.started_at AS "startedAt", r.finished_at AS "finishedAt", r.created_at AS "createdAt"
  FROM agent_runs r
  JOIN agents a ON a.id = r.agent_id AND a.organization_id = r.organization_id
`;

function mapRun(row: RunRow): AgentRun {
  return {
    id: row.id,
    agentId: row.agentId,
    agentName: row.agentName,
    workflowRunId: row.workflowRunId,
    source: row.source,
    status: row.status,
    input: row.input ?? {},
    output: row.output,
    usageInputTokens: Number(row.usageInputTokens),
    usageOutputTokens: Number(row.usageOutputTokens),
    costMicros: Number(row.costMicros),
    traceId: row.traceId,
    startedAt: row.startedAt ? new Date(row.startedAt).toISOString() : null,
    finishedAt: row.finishedAt ? new Date(row.finishedAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

function estimateTokens(value: string): number {
  return Math.max(1, Math.ceil(value.length / 4));
}

function quoteCost(inputTokens: number, outputTokens: number): number {
  return inputTokens + outputTokens * 3;
}

async function assertWithinLimits(db: Db, organizationId: string): Promise<void> {
  const limits = await db.query<{
    metric: string;
    period: 'daily' | 'monthly';
    limitValue: string;
  }>(
    `SELECT metric, period, limit_value::text AS "limitValue"
     FROM usage_limits
     WHERE organization_id = $1 AND enabled = true`,
    [organizationId],
  );

  for (const limit of limits.rows) {
    const unit = limit.period === 'daily' ? 'day' : 'month';
    const used = await db.query<{ total: string }>(
      `SELECT COALESCE(sum(quantity), 0)::text AS total
       FROM usage_events
       WHERE organization_id = $1 AND metric = $2
         AND occurred_at >= date_trunc('${unit}', now())`,
      [organizationId, limit.metric],
    );
    if (Number(used.rows[0]?.total ?? 0) >= Number(limit.limitValue)) {
      throw new AppError(
        429,
        'USAGE_LIMIT_EXCEEDED',
        `The ${limit.period} ${limit.metric.replaceAll('_', ' ')} limit has been reached.`,
        { details: { metric: limit.metric, period: limit.period } },
      );
    }
  }
}

interface RunOptions {
  source: 'manual' | 'workflow';
  workflowRunId?: string;
  meta?: { ip?: string; requestId?: string };
}

export async function performAgentRun(
  db: Db,
  auth: AuthContext,
  agentId: string,
  input: StartAgentRunInput,
  options: RunOptions,
): Promise<AgentRunDetail> {
  const agentResult = await db.query<AgentRow>(
    `SELECT a.id, a.name, a.model, a.status,
            pv.version AS "promptVersion", pv.content AS "promptContent"
     FROM agents a
     LEFT JOIN agent_prompt_versions pv ON pv.id = a.current_prompt_version_id
     WHERE a.organization_id = $1 AND a.id = $2`,
    [auth.organizationId, agentId],
  );
  const agent = agentResult.rows[0];
  if (!agent) throw notFound('Agent not found.');
  if (agent.status === 'archived') {
    throw new AppError(409, 'AGENT_ARCHIVED', 'Archived agents cannot be executed.');
  }

  await assertWithinLimits(db, auth.organizationId);

  if (input.toolId) {
    const allowed = await isToolAllowed(db, auth.organizationId, agentId, input.toolId);
    if (!allowed) {
      throw forbidden("The requested tool is not in this agent's allowlist.");
    }
  }

  const prompt = agent.promptContent ?? '';
  const renderedPrompt = prompt.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key: string) => {
    return input.variables[key] ?? match;
  });
  const inputTokens = estimateTokens(`${renderedPrompt}\n${input.message}`);
  const outputText =
    `Simulated provider response from ${agent.name}: ${input.message}\n\n` +
    'No external model provider is connected in this release. This response is generated ' +
    'deterministically by the execution service so traces, usage and limits can be verified.';
  const redaction = redactOutput(outputText);
  const safeOutputText = redaction.text;
  const outputTokens = estimateTokens(safeOutputText);
  const costMicros = quoteCost(inputTokens, outputTokens);

  const knowledge = await db.query<{ title: string; content: string }>(
    `SELECT d.title, c.content
     FROM knowledge_chunks c
     JOIN knowledge_documents d ON d.id = c.document_id
     WHERE c.organization_id = $1 AND d.status = 'ready'
       AND to_tsvector('english', c.content) @@ plainto_tsquery('english', $2)
     ORDER BY length(c.content) ASC
     LIMIT 3`,
    [auth.organizationId, input.message],
  );

  const citations = [...new Set(knowledge.rows.map((row) => row.title))];
  const output = {
    text: safeOutputText,
    citations,
    simulated: true,
    redacted: redaction.redacted,
    ...(redaction.redacted ? { redactionLabels: redaction.labels } : {}),
    ...(input.toolId ? { toolId: input.toolId } : {}),
  };

  const runResult = await db.query<{ id: string; traceId: string }>(
    `INSERT INTO agent_runs
       (organization_id, agent_id, prompt_version_id, status, input, output, error_message,
        usage_input_tokens, usage_output_tokens, cost_micros, source, workflow_run_id,
        created_by, started_at, finished_at)
     VALUES ($1, $2, (
       SELECT current_prompt_version_id FROM agents WHERE organization_id = $1 AND id = $2
     ), 'succeeded', $3, $4, NULL, $5, $6, $7, $8, $9, $10, now(), now())
     RETURNING id, trace_id AS "traceId"`,
    [
      auth.organizationId,
      agentId,
      JSON.stringify({ message: input.message, variables: input.variables }),
      JSON.stringify(output),
      inputTokens,
      outputTokens,
      costMicros,
      options.source,
      options.workflowRunId ?? null,
      auth.userId,
    ],
  );
  const runId = runResult.rows[0]!.id;

  const traceEvents: Array<{ type: string; payload: Record<string, unknown> }> = [
    {
      type: 'prompt.resolve',
      payload: { model: agent.model, promptVersion: agent.promptVersion ?? 0, simulated: true },
    },
    {
      type: 'knowledge.search',
      payload: { retrieved: knowledge.rows.length, citations },
    },
    {
      type: 'provider.call',
      payload: {
        provider: 'simulated',
        model: agent.model,
        latencyMs: 1,
        inputTokens,
        outputTokens,
        simulated: true,
      },
    },
    {
      type: 'run.completed',
      payload: { status: 'succeeded', costMicros, simulated: true },
    },
  ];

  for (const [sequence, event] of traceEvents.entries()) {
    await db.query(
      `INSERT INTO trace_events (organization_id, agent_run_id, sequence, event_type, payload)
       VALUES ($1, $2, $3, $4, $5)`,
      [auth.organizationId, runId, sequence, event.type, JSON.stringify(event.payload)],
    );
  }

  await db.query(
    `INSERT INTO provider_calls
       (organization_id, agent_run_id, provider, model, status, request_payload,
        response_payload, latency_ms, input_tokens, output_tokens, cost_micros)
     VALUES ($1, $2, 'simulated', $3, 'succeeded', $4, $5, 1, $6, $7, $8)`,
    [
      auth.organizationId,
      runId,
      agent.model,
      JSON.stringify({ message: input.message, simulated: true }),
      JSON.stringify({ simulated: true }),
      inputTokens,
      outputTokens,
      costMicros,
    ],
  );

  const usageEvents: Array<[string, number]> = [
    ['input_tokens', inputTokens],
    ['output_tokens', outputTokens],
    ['agent_runs', 1],
    ['cost_micros', costMicros],
  ];
  for (const [metric, quantity] of usageEvents) {
    await db.query(
      `INSERT INTO usage_events
         (organization_id, metric, quantity, agent_run_id, metadata)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        auth.organizationId,
        metric,
        quantity,
        runId,
        JSON.stringify({ simulated: true, source: options.source }),
      ],
    );
  }

  await recordAudit(db, {
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: 'agent.run.succeeded',
    resourceType: 'agent_run',
    resourceId: runId,
    metadata: {
      agentId,
      source: options.source,
      inputTokens,
      outputTokens,
      simulated: true,
    },
    ...(options.meta?.ip ? { ip: options.meta.ip } : {}),
    ...(options.meta?.requestId ? { requestId: options.meta.requestId } : {}),
  });

  return findRun(db, auth.organizationId, runId);
}

async function findRun(
  db: Db,
  organizationId: string,
  runId: string,
): Promise<AgentRunDetail> {
  const runResult = await db.query<RunRow>(
    `${RUN_SELECT} WHERE r.organization_id = $1 AND r.id = $2`,
    [organizationId, runId],
  );
  const run = runResult.rows[0];
  if (!run) throw notFound('Agent run not found.');

  const traces = await db.query<TraceRow>(
    `SELECT id::text AS id, sequence, event_type AS "eventType", payload, created_at AS "createdAt"
     FROM trace_events
     WHERE organization_id = $1 AND agent_run_id = $2
     ORDER BY sequence ASC`,
    [organizationId, runId],
  );
  const calls = await db.query<ProviderRow>(
    `SELECT id, provider, model, status, latency_ms AS "latencyMs",
            input_tokens AS "inputTokens", output_tokens AS "outputTokens",
            cost_micros::text AS "costMicros", created_at AS "createdAt"
     FROM provider_calls
     WHERE organization_id = $1 AND agent_run_id = $2
     ORDER BY created_at ASC`,
    [organizationId, runId],
  );

  return {
    run: mapRun(run),
    traces: traces.rows.map(
      (trace): TraceEvent => ({
        id: trace.id,
        sequence: trace.sequence,
        eventType: trace.eventType,
        payload: trace.payload ?? {},
        createdAt: new Date(trace.createdAt).toISOString(),
      }),
    ),
    providerCalls: calls.rows.map(
      (call): ProviderCall => ({
        id: call.id,
        provider: call.provider,
        model: call.model,
        status: call.status,
        latencyMs: call.latencyMs,
        inputTokens: call.inputTokens,
        outputTokens: call.outputTokens,
        costMicros: Number(call.costMicros),
        createdAt: new Date(call.createdAt).toISOString(),
      }),
    ),
  };
}

export interface StartRunResult {
  detail: AgentRunDetail;
  replayed: boolean;
}

function hashRequest(agentId: string, input: StartAgentRunInput): string {
  return createHash('sha256')
    .update(JSON.stringify({ agentId, message: input.message, variables: input.variables, toolId: input.toolId ?? null }))
    .digest('hex');
}

interface IdempotencyRow {
  requestHash: string;
  responseStatus: number;
  responseBody: AgentRunDetail;
  expiresAt: Date;
}

export async function startAgentRun(
  auth: AuthContext,
  agentId: string,
  input: StartAgentRunInput,
  meta: { ip?: string; requestId?: string },
  idempotencyKey?: string,
): Promise<StartRunResult> {
  if (!idempotencyKey) {
    const detail = await withTransaction((client) =>
      performAgentRun(client, auth, agentId, input, { source: 'manual', meta }),
    );
    return { detail, replayed: false };
  }

  const requestHash = hashRequest(agentId, input);

  try {
    return await withTransaction(async (client) => {
      const existing = await client.query<IdempotencyRow>(
        `SELECT request_hash AS "requestHash", response_status AS "responseStatus",
                response_body AS "responseBody", expires_at AS "expiresAt"
         FROM idempotency_keys
         WHERE organization_id = $1 AND key = $2`,
        [auth.organizationId, idempotencyKey],
      );

      const record = existing.rows[0];
      if (record && record.expiresAt.getTime() > Date.now()) {
        if (record.requestHash !== requestHash) {
          throw new AppError(
            409,
            'IDEMPOTENCY_KEY_REUSED',
            'This idempotency key was already used with a different request.',
          );
        }
        return { detail: record.responseBody, replayed: true };
      }

      const detail = await performAgentRun(client, auth, agentId, input, {
        source: 'manual',
        meta,
      });

      await client.query(
        `INSERT INTO idempotency_keys
           (organization_id, key, request_hash, response_status, response_body, expires_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, now() + interval '24 hours')`,
        [
          auth.organizationId,
          idempotencyKey,
          requestHash,
          201,
          JSON.stringify(detail),
        ],
      );

      return { detail, replayed: false };
    });
  } catch (error) {
    // A concurrent request with the same key won the race and inserted first.
    // Re-read the stored response so both callers observe the same result.
    if (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: string }).code === '23505'
    ) {
      const stored = await query<IdempotencyRow>(
        `SELECT request_hash AS "requestHash", response_status AS "responseStatus",
                response_body AS "responseBody"
         FROM idempotency_keys
         WHERE organization_id = $1 AND key = $2`,
        [auth.organizationId, idempotencyKey],
      );
      const row = stored.rows[0];
      if (row) {
        if (row.requestHash !== requestHash) {
          throw new AppError(
            409,
            'IDEMPOTENCY_KEY_REUSED',
            'This idempotency key was already used with a different request.',
          );
        }
        return { detail: row.responseBody, replayed: true };
      }
    }
    throw error;
  }
}

export async function listAgentRuns(
  auth: AuthContext,
  input: AgentRunListQuery,
): Promise<{ runs: AgentRun[]; pagination: PageMeta }> {
  const offset = (input.page - 1) * input.pageSize;
  const filter = `r.organization_id = $1 AND ($2::uuid IS NULL OR r.agent_id = $2)`;
  const [list, count] = await Promise.all([
    query<RunRow>(
      `${RUN_SELECT}
       WHERE ${filter}
       ORDER BY r.created_at DESC, r.id ASC
       LIMIT $3 OFFSET $4`,
      [auth.organizationId, input.agentId ?? null, input.pageSize, offset],
    ),
    query<{ count: string }>(
      `SELECT count(*)::text AS count FROM agent_runs r WHERE ${filter}`,
      [auth.organizationId, input.agentId ?? null],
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

export async function getAgentRun(auth: AuthContext, runId: string): Promise<AgentRunDetail> {
  return findRun({ query } as unknown as Db, auth.organizationId, runId);
}

export async function getUsageSummary(auth: AuthContext): Promise<UsageSummary> {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);

  const totals = await query<{ metric: string; total: string }>(
    `SELECT metric, COALESCE(sum(quantity), 0)::text AS total
     FROM usage_events
     WHERE organization_id = $1 AND occurred_at >= $2 AND occurred_at < $3
     GROUP BY metric`,
    [auth.organizationId, start, end],
  );
  const totalMap = new Map(totals.rows.map((row) => [row.metric, Number(row.total)]));

  const limits = await query<{
    metric: UsageLimitStatus['metric'];
    period: UsageLimitStatus['period'];
    limitValue: string;
  }>(
    `SELECT metric, period, limit_value::text AS "limitValue"
     FROM usage_limits
     WHERE organization_id = $1 AND enabled = true
     ORDER BY metric ASC`,
    [auth.organizationId],
  );

  const limitStatuses: UsageLimitStatus[] = [];
  for (const limit of limits.rows) {
    const unit = limit.period === 'daily' ? 'day' : 'month';
    const used = await query<{ total: string }>(
      `SELECT COALESCE(sum(quantity), 0)::text AS total
       FROM usage_events
       WHERE organization_id = $1 AND metric = $2
         AND occurred_at >= date_trunc('${unit}', now())`,
      [auth.organizationId, limit.metric],
    );
    const limitValue = Number(limit.limitValue);
    const usedValue = Number(used.rows[0]?.total ?? 0);
    limitStatuses.push({
      metric: limit.metric,
      period: limit.period,
      limitValue,
      used: usedValue,
      percent: limitValue === 0 ? 100 : Math.min(100, Math.round((usedValue / limitValue) * 100)),
    });
  }

  const dailyRows = await query<{
    date: Date;
    metric: string;
    total: string;
  }>(
    `SELECT date_trunc('day', occurred_at) AS date, metric, sum(quantity)::text AS total
     FROM usage_events
     WHERE organization_id = $1 AND occurred_at >= now() - interval '13 days'
     GROUP BY date_trunc('day', occurred_at), metric
     ORDER BY date ASC`,
    [auth.organizationId],
  );

  const dailyMap = new Map<string, UsageDayPoint>();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    day.setUTCDate(day.getUTCDate() - offset);
    const key = day.toISOString().slice(0, 10);
    dailyMap.set(key, {
      date: key,
      inputTokens: 0,
      outputTokens: 0,
      agentRuns: 0,
      costMicros: 0,
    });
  }
  for (const row of dailyRows.rows) {
    const key = new Date(row.date).toISOString().slice(0, 10);
    const point = dailyMap.get(key);
    if (!point) continue;
    const value = Number(row.total);
    if (row.metric === 'input_tokens') point.inputTokens += value;
    if (row.metric === 'output_tokens') point.outputTokens += value;
    if (row.metric === 'agent_runs') point.agentRuns += value;
    if (row.metric === 'cost_micros') point.costMicros += value;
  }

  return {
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    totals: {
      inputTokens: totalMap.get('input_tokens') ?? 0,
      outputTokens: totalMap.get('output_tokens') ?? 0,
      agentRuns: totalMap.get('agent_runs') ?? 0,
      costMicros: totalMap.get('cost_micros') ?? 0,
    },
    limits: limitStatuses,
    daily: [...dailyMap.values()],
  };
}
