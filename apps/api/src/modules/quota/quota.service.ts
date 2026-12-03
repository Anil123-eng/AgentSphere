import type {
  CheckQuotaInput,
  CostSnapshot,
  CreateQuotaConfigInput,
  QuotaCheckResult,
  QuotaConfig,
  RecordUsageInput,
  UpdateQuotaConfigInput,
  UsageRecord,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, notFound } from '../../lib/errors.js';

interface QuotaConfigRow {
  id: string;
  organization_id: string;
  period: string;
  max_runs_per_day: number | null;
  max_tokens_per_day: number | null;
  max_cost_usd_per_day: number | null;
  max_concurrent_runs: number | null;
  created_at: Date;
  updated_at: Date;
}

interface UsageRecordRow {
  organization_id: string;
  period_start: Date;
  period_end: Date;
  runs_count: number;
  tokens_used: number;
  cost_usd: number;
}

interface CostSnapshotRow {
  id: string;
  organization_id: string;
  run_id: string | null;
  model: string | null;
  provider: string | null;
  tokens_used: number;
  cost_usd: number;
  created_at: Date;
}

function mapQuotaConfig(row: QuotaConfigRow): QuotaConfig {
  return {
    id: row.id,
    organizationId: row.organization_id,
    period: row.period as 'day' | 'month',
    maxRunsPerDay: row.max_runs_per_day,
    maxTokensPerDay: row.max_tokens_per_day,
    maxCostUsdPerDay: row.max_cost_usd_per_day === null ? null : Number(row.max_cost_usd_per_day),
    maxConcurrentRuns: row.max_concurrent_runs,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapUsageRecord(row: UsageRecordRow): UsageRecord {
  return {
    organizationId: row.organization_id,
    periodStart: new Date(row.period_start).toISOString(),
    periodEnd: new Date(row.period_end).toISOString(),
    runsCount: row.runs_count,
    tokensUsed: row.tokens_used,
    costUsd: Number(row.cost_usd),
  };
}

function mapCostSnapshot(row: CostSnapshotRow): CostSnapshot {
  return {
    id: row.id,
    organizationId: row.organization_id,
    runId: row.run_id,
    model: row.model,
    provider: row.provider,
    tokensUsed: row.tokens_used,
    costUsd: Number(row.cost_usd),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function periodBounds(period: 'day' | 'month'): { start: Date; end: Date } {
  const now = new Date();
  const start = new Date(now);
  const end = new Date(now);
  if (period === 'day') {
    start.setHours(0, 0, 0, 0);
    end.setDate(start.getDate() + 1);
    end.setHours(0, 0, 0, 0);
  } else {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    end.setMonth(start.getMonth() + 1);
    end.setDate(1);
    end.setHours(0, 0, 0, 0);
  }
  return { start, end };
}

export async function getQuotaConfig(
  auth: AuthContext,
  organizationId?: string,
): Promise<QuotaConfig | null> {
  const orgId = organizationId ?? auth.organizationId;
  const result = await query<QuotaConfigRow>(
    `SELECT id, organization_id, period, max_runs_per_day, max_tokens_per_day,
            max_cost_usd_per_day, max_concurrent_runs, created_at, updated_at
     FROM quota_configs
     WHERE organization_id = $1 AND period = 'day'
     ORDER BY created_at DESC LIMIT 1`,
    [orgId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return mapQuotaConfig(row);
}

export async function setQuotaConfig(
  auth: AuthContext,
  input: CreateQuotaConfigInput,
  meta: { ip?: string; requestId?: string },
): Promise<QuotaConfig> {
  const organizationId = input.organizationId ?? auth.organizationId;
  const period = input.period ?? 'day';

  return withTransaction(async (client) => {
    const existing = await client.query<{ id: string }>(
      'SELECT id FROM quota_configs WHERE organization_id = $1 AND period = $2',
      [organizationId, period],
    );

    let row: QuotaConfigRow;
    if (existing.rows[0]) {
      const updated = await client.query<QuotaConfigRow>(
        `UPDATE quota_configs
         SET max_runs_per_day = $3, max_tokens_per_day = $4,
             max_cost_usd_per_day = $5, max_concurrent_runs = $6,
             updated_at = now()
         WHERE organization_id = $1 AND period = $2
         RETURNING id, organization_id, period, max_runs_per_day, max_tokens_per_day,
                  max_cost_usd_per_day, max_concurrent_runs, created_at, updated_at`,
        [organizationId, period,
         input.maxRunsPerDay ?? null, input.maxTokensPerDay ?? null,
         input.maxCostUsdPerDay ?? null, input.maxConcurrentRuns ?? null],
      );
      row = updated.rows[0]!;
    } else {
      const created = await client.query<QuotaConfigRow>(
        `INSERT INTO quota_configs
           (organization_id, period, max_runs_per_day, max_tokens_per_day,
            max_cost_usd_per_day, max_concurrent_runs)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, organization_id, period, max_runs_per_day, max_tokens_per_day,
                  max_cost_usd_per_day, max_concurrent_runs, created_at, updated_at`,
        [organizationId, period,
         input.maxRunsPerDay ?? null, input.maxTokensPerDay ?? null,
         input.maxCostUsdPerDay ?? null, input.maxConcurrentRuns ?? null],
      );
      row = created.rows[0]!;
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'quota.config.updated',
      resourceType: 'quota_config',
      resourceId: row.id,
      metadata: { organizationId, period },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapQuotaConfig(row);
  });
}

export async function getUsage(auth: AuthContext): Promise<UsageRecord[]> {
  const result = await query<UsageRecordRow>(
    `SELECT organization_id, period_start, period_end, runs_count, tokens_used, cost_usd
     FROM usage_records
     WHERE organization_id = $1
     ORDER BY period_start DESC`,
    [auth.organizationId],
  );
  return result.rows.map(mapUsageRecord);
}

export async function recordUsage(
  auth: AuthContext,
  input: RecordUsageInput,
  meta: { ip?: string; requestId?: string },
): Promise<UsageRecord> {
  const { start, end } = periodBounds('day');

  return withTransaction(async (client) => {
    const existing = await client.query<{ id: string }>(
      'SELECT id FROM usage_records WHERE organization_id = $1 AND period_start = $2',
      [auth.organizationId, start],
    );

    let row: UsageRecordRow;
    if (existing.rows[0]) {
      const updated = await client.query<UsageRecordRow>(
        `UPDATE usage_records
         SET runs_count = runs_count + $3, tokens_used = tokens_used + $4,
             cost_usd = cost_usd + $5, updated_at = now()
         WHERE organization_id = $1 AND period_start = $2
         RETURNING organization_id, period_start, period_end, runs_count, tokens_used, cost_usd`,
        [auth.organizationId, start, input.runs, input.tokens, input.costUsd],
      );
      row = updated.rows[0]!;
    } else {
      const created = await client.query<UsageRecordRow>(
        `INSERT INTO usage_records
           (organization_id, period_start, period_end, runs_count, tokens_used, cost_usd)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING organization_id, period_start, period_end, runs_count, tokens_used, cost_usd`,
        [auth.organizationId, start, end, input.runs, input.tokens, input.costUsd],
      );
      row = created.rows[0]!;
    }

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'quota.usage.recorded',
      resourceType: 'usage_record',
      resourceId: row.organization_id,
      metadata: { runs: input.runs, tokens: input.tokens, costUsd: input.costUsd },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapUsageRecord(row);
  });
}

export async function checkQuota(
  auth: AuthContext,
  input: CheckQuotaInput,
): Promise<QuotaCheckResult> {
  const config = await getQuotaConfig(auth, input.organizationId);
  const usage = await getUsage(auth);
  const current = usage.find((u) => {
    const ps = new Date(u.periodStart);
    const pe = new Date(u.periodEnd);
    const now = new Date();
    return ps <= now && now < pe;
  });

  const remaining: QuotaCheckResult['remaining'] = {
    runs: config?.maxRunsPerDay ?? null,
    tokens: config?.maxTokensPerDay ?? null,
    costUsd: config?.maxCostUsdPerDay ?? null,
    concurrentRuns: config?.maxConcurrentRuns ?? null,
  };

  if (config) {
    const runsUsed = current?.runsCount ?? 0;
    const tokensUsed = current?.tokensUsed ?? 0;
    const costUsed = current ? Number(current.costUsd) : 0;

    if (config.maxRunsPerDay !== null && runsUsed + 1 > config.maxRunsPerDay) {
      return {
        allowed: false,
        reason: `Daily run limit of ${config.maxRunsPerDay} reached.`,
        remaining: {
          ...remaining,
          runs: Math.max(0, config.maxRunsPerDay - runsUsed),
        },
      };
    }
    if (config.maxTokensPerDay !== null && tokensUsed + input.estimatedTokens > config.maxTokensPerDay) {
      return {
        allowed: false,
        reason: `Daily token limit of ${config.maxTokensPerDay} would be exceeded.`,
        remaining: {
          ...remaining,
          tokens: Math.max(0, config.maxTokensPerDay - tokensUsed),
        },
      };
    }
    if (config.maxCostUsdPerDay !== null && costUsed + input.estimatedCostUsd > config.maxCostUsdPerDay) {
      return {
        allowed: false,
        reason: `Daily cost limit of $${config.maxCostUsdPerDay} would be exceeded.`,
        remaining: {
          ...remaining,
          costUsd: Math.max(0, Number(config.maxCostUsdPerDay) - costUsed),
        },
      };
    }
    if (config.maxConcurrentRuns !== null && runsUsed >= config.maxConcurrentRuns) {
      return {
        allowed: false,
        reason: `Concurrent run limit of ${config.maxConcurrentRuns} reached.`,
        remaining: {
          ...remaining,
          concurrentRuns: 0,
        },
      };
    }
  }

  if (config) {
    if (config.maxRunsPerDay !== null) {
      remaining.runs = Math.max(0, config.maxRunsPerDay - ((current?.runsCount ?? 0) + 1));
    }
    if (config.maxTokensPerDay !== null) {
      remaining.tokens = Math.max(0, config.maxTokensPerDay - ((current?.tokensUsed ?? 0) + input.estimatedTokens));
    }
    if (config.maxCostUsdPerDay !== null) {
      remaining.costUsd = Math.max(0, Number(config.maxCostUsdPerDay) - ((current ? Number(current.costUsd) : 0) + input.estimatedCostUsd));
    }
  }

  return { allowed: true, remaining };
}

export async function recordCostSnapshot(
  organizationId: string,
  runId: string | null,
  model: string | null,
  provider: string | null,
  tokensUsed: number,
  costUsd: number,
): Promise<CostSnapshot> {
  const result = await query<CostSnapshotRow>(
    `INSERT INTO cost_snapshots
       (organization_id, run_id, model, provider, tokens_used, cost_usd)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, organization_id, run_id, model, provider, tokens_used, cost_usd, created_at`,
    [organizationId, runId ?? null, model ?? null, provider ?? null, tokensUsed, costUsd],
  );
  return mapCostSnapshot(result.rows[0]!);
}

export async function getCostSnapshots(auth: AuthContext): Promise<CostSnapshot[]> {
  const result = await query<CostSnapshotRow>(
    `SELECT id, organization_id, run_id, model, provider, tokens_used, cost_usd, created_at
     FROM cost_snapshots
     WHERE organization_id = $1
     ORDER BY created_at DESC`,
    [auth.organizationId],
  );
  return result.rows.map(mapCostSnapshot);
}

export async function updateQuotaConfig(
  auth: AuthContext,
  organizationId: string,
  input: UpdateQuotaConfigInput,
  meta: { ip?: string; requestId?: string },
): Promise<QuotaConfig> {
  return withTransaction(async (client) => {
    const assignments: string[] = [];
    const values: unknown[] = [organizationId];
    let parameter = 2;

    if (input.period !== undefined) {
      assignments.push(`period = $${parameter}`);
      values.push(input.period);
      parameter += 1;
    }
    if (input.maxRunsPerDay !== undefined) {
      assignments.push(`max_runs_per_day = $${parameter}`);
      values.push(input.maxRunsPerDay);
      parameter += 1;
    }
    if (input.maxTokensPerDay !== undefined) {
      assignments.push(`max_tokens_per_day = $${parameter}`);
      values.push(input.maxTokensPerDay);
      parameter += 1;
    }
    if (input.maxCostUsdPerDay !== undefined) {
      assignments.push(`max_cost_usd_per_day = $${parameter}`);
      values.push(input.maxCostUsdPerDay);
      parameter += 1;
    }
    if (input.maxConcurrentRuns !== undefined) {
      assignments.push(`max_concurrent_runs = $${parameter}`);
      values.push(input.maxConcurrentRuns);
      parameter += 1;
    }

    if (assignments.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Provide at least one field to update.');
    }

    assignments.push(`updated_at = now()`);

    const updated = await client.query<QuotaConfigRow>(
      `UPDATE quota_configs
       SET ${assignments.join(', ')}
       WHERE organization_id = $1
       RETURNING id, organization_id, period, max_runs_per_day, max_tokens_per_day,
                max_cost_usd_per_day, max_concurrent_runs, created_at, updated_at`,
      values,
    );
    if (!updated.rows[0]) throw notFound('Quota config not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'quota.config.updated',
      resourceType: 'quota_config',
      resourceId: updated.rows[0]!.id,
      metadata: { organizationId, fields: Object.keys(input) },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapQuotaConfig(updated.rows[0]!);
  });
}
