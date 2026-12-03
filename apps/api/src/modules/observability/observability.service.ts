import type {
  ObservabilitySummary,
  ObservabilitySummaryInput,
  ProviderCallListItem,
  ProviderCallListQuery,
  TraceEventListItem,
  TraceEventListQuery,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import { query } from '../../db/client.js';

interface TraceEventRow {
  id: string;
  sequence: number;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: Date;
}

interface ProviderCallRow {
  id: string;
  provider: string;
  model: string;
  status: string;
  latencyMs: number | null;
  inputTokens: number;
  outputTokens: number;
  costMicros: string;
  createdAt: Date;
}

const TRACE_EVENT_SELECT = `
  SELECT id, sequence, event_type AS "eventType", payload, created_at AS "createdAt"
  FROM trace_events
`;

const PROVIDER_CALL_SELECT = `
  SELECT id, provider, model, status, latency_ms AS "latencyMs",
         input_tokens AS "inputTokens", output_tokens AS "outputTokens",
         cost_micros::text AS "costMicros", created_at AS "createdAt"
  FROM provider_calls
`;

function mapTraceEvent(row: TraceEventRow): TraceEventListItem {
  return {
    id: row.id,
    sequence: row.sequence,
    eventType: row.eventType,
    payload: row.payload ?? {},
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

function mapProviderCall(row: ProviderCallRow): ProviderCallListItem {
  return {
    id: row.id,
    provider: row.provider,
    model: row.model,
    status: row.status as ProviderCallListItem['status'],
    latencyMs: row.latencyMs,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    costMicros: Number(row.costMicros),
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listTraceEvents(
  auth: AuthContext,
  input: TraceEventListQuery,
): Promise<{ events: TraceEventListItem[]; total: number }> {
  const offset = (input.page - 1) * input.pageSize;
  const filters: string[] = ['organization_id = $1'];
  const values: unknown[] = [auth.organizationId];
  let parameter = 2;

  if (input.agentRunId !== undefined) {
    filters.push(`agent_run_id = $${parameter}`);
    values.push(input.agentRunId);
    parameter += 1;
  }
  if (input.eventType !== undefined) {
    filters.push(`event_type = $${parameter}`);
    values.push(input.eventType);
    parameter += 1;
  }

  const [list, count] = await Promise.all([
    query<TraceEventRow>(
      `${TRACE_EVENT_SELECT} WHERE ${filters.join(' AND ')}
       ORDER BY created_at DESC, sequence ASC
       LIMIT $${parameter} OFFSET $${parameter + 1}`,
      [...values, input.pageSize, offset],
    ),
    query<{ count: string }>(
      `SELECT count(*)::text AS count FROM trace_events WHERE ${filters.join(' AND ')}`,
      values,
    ),
  ]);

  return {
    events: list.rows.map(mapTraceEvent),
    total: Number(count.rows[0]?.count ?? 0),
  };
}

export async function listProviderCalls(
  auth: AuthContext,
  input: ProviderCallListQuery,
): Promise<{ calls: ProviderCallListItem[]; total: number }> {
  const offset = (input.page - 1) * input.pageSize;
  const filters: string[] = ['organization_id = $1'];
  const values: unknown[] = [auth.organizationId];
  let parameter = 2;

  if (input.agentRunId !== undefined) {
    filters.push(`agent_run_id = $${parameter}`);
    values.push(input.agentRunId);
    parameter += 1;
  }
  if (input.provider !== undefined) {
    filters.push(`provider = $${parameter}`);
    values.push(input.provider);
    parameter += 1;
  }
  if (input.status !== undefined) {
    filters.push(`status = $${parameter}`);
    values.push(input.status);
    parameter += 1;
  }

  const [list, count] = await Promise.all([
    query<ProviderCallRow>(
      `${PROVIDER_CALL_SELECT} WHERE ${filters.join(' AND ')}
       ORDER BY created_at DESC, id ASC
       LIMIT $${parameter} OFFSET $${parameter + 1}`,
      [...values, input.pageSize, offset],
    ),
    query<{ count: string }>(
      `SELECT count(*)::text AS count FROM provider_calls WHERE ${filters.join(' AND ')}`,
      values,
    ),
  ]);

  return {
    calls: list.rows.map(mapProviderCall),
    total: Number(count.rows[0]?.count ?? 0),
  };
}

export async function getObservabilitySummary(
  auth: AuthContext,
  input: ObservabilitySummaryInput,
): Promise<ObservabilitySummary> {
  const periodMap: Record<string, string> = {
    hour: 'hour',
    day: 'day',
    week: 'week',
    month: 'month',
  };
  const period = periodMap[input.period] ?? 'day';
  const intervalLiteral = `interval '1 ${period}'`;

  const runSql = `
    SELECT
      count(*)::text AS total,
      count(*) FILTER (WHERE status = 'succeeded')::text AS succeeded,
      count(*) FILTER (WHERE status IN ('failed', 'cancelled'))::text AS failed
    FROM agent_runs
    WHERE organization_id = $1
      AND created_at >= now() - ${intervalLiteral}
  `;

  const callSql = `
    SELECT
      count(*)::text AS total,
      COALESCE(sum(cost_micros), 0)::text AS cost,
      COALESCE(sum(input_tokens), 0)::text AS inputTokens,
      COALESCE(sum(output_tokens), 0)::text AS outputTokens
    FROM provider_calls
    WHERE organization_id = $1
      AND created_at >= now() - ${intervalLiteral}
  `;

  const providerSql = `
    SELECT provider,
           count(*)::text AS calls,
           COALESCE(sum(cost_micros), 0)::text AS cost
    FROM provider_calls
    WHERE organization_id = $1
      AND created_at >= now() - ${intervalLiteral}
    GROUP BY provider
    ORDER BY calls DESC
  `;

  const [runStats, callStats, providerStats] = await Promise.all([
    query<{ total: string; succeeded: string; failed: string }>(runSql, [auth.organizationId]),
    query<{ total: string; cost: string; inputTokens: string; outputTokens: string }>(callSql, [auth.organizationId]),
    query<{ provider: string; calls: string; cost: string }>(providerSql, [auth.organizationId]),
  ]);

  const runs = runStats.rows[0];
  const calls = callStats.rows[0];
  const providers = providerStats.rows;

  return {
    period,
    totalAgentRuns: Number(runs?.total ?? 0),
    successfulAgentRuns: Number(runs?.succeeded ?? 0),
    failedAgentRuns: Number(runs?.failed ?? 0),
    totalProviderCalls: Number(calls?.total ?? 0),
    totalCostMicros: Number(calls?.cost ?? 0),
    totalInputTokens: Number(calls?.inputTokens ?? 0),
    totalOutputTokens: Number(calls?.outputTokens ?? 0),
    byProvider: providers.map((p) => ({
      provider: p.provider,
      calls: Number(p.calls),
      costMicros: Number(p.cost),
    })),
  };
}

export async function getTraceEventsForAgentRun(
  auth: AuthContext,
  agentRunId: string,
): Promise<TraceEventListItem[]> {
  const result = await query<TraceEventRow>(
    `${TRACE_EVENT_SELECT}
     WHERE organization_id = $1 AND agent_run_id = $2
     ORDER BY sequence ASC`,
    [auth.organizationId, agentRunId],
  );
  return result.rows.map(mapTraceEvent);
}

export async function getProviderCallsForAgentRun(
  auth: AuthContext,
  agentRunId: string,
): Promise<ProviderCallListItem[]> {
  const result = await query<ProviderCallRow>(
    `${PROVIDER_CALL_SELECT}
     WHERE organization_id = $1 AND agent_run_id = $2
     ORDER BY created_at ASC`,
    [auth.organizationId, agentRunId],
  );
  return result.rows.map(mapProviderCall);
}
