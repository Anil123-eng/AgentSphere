import { z } from 'zod';
import { uuidSchema } from './common.js';

export const quotaPeriodSchema = z.enum(['day', 'month']);

export const createQuotaConfigSchema = z
  .object({
    organizationId: uuidSchema.optional(),
    period: quotaPeriodSchema.default('day'),
    maxRunsPerDay: z.number().int().min(0).optional(),
    maxTokensPerDay: z.number().int().min(0).optional(),
    maxCostUsdPerDay: z.number().nonnegative().optional(),
    maxConcurrentRuns: z.number().int().min(0).optional(),
  })
  .strict();

export const updateQuotaConfigSchema = z
  .object({
    period: quotaPeriodSchema.optional(),
    maxRunsPerDay: z.number().int().min(0).optional(),
    maxTokensPerDay: z.number().int().min(0).optional(),
    maxCostUsdPerDay: z.number().nonnegative().optional(),
    maxConcurrentRuns: z.number().int().min(0).optional(),
  })
  .strict();

export const quotaConfigParamSchema = z.object({ id: uuidSchema });

export const recordUsageSchema = z
  .object({
    organizationId: uuidSchema,
    runs: z.number().int().min(0).default(0),
    tokens: z.number().int().min(0).default(0),
    costUsd: z.number().nonnegative().default(0),
  })
  .strict();

export const checkQuotaSchema = z
  .object({
    organizationId: uuidSchema,
    estimatedTokens: z.number().int().min(0).default(0),
    estimatedCostUsd: z.number().nonnegative().default(0),
  })
  .strict();

export interface QuotaConfig {
  id: string;
  organizationId: string;
  period: 'day' | 'month';
  maxRunsPerDay: number | null;
  maxTokensPerDay: number | null;
  maxCostUsdPerDay: number | null;
  maxConcurrentRuns: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface UsageRecord {
  organizationId: string;
  periodStart: string;
  periodEnd: string;
  runsCount: number;
  tokensUsed: number;
  costUsd: number;
}

export interface CostSnapshot {
  id: string;
  organizationId: string;
  runId: string | null;
  model: string | null;
  provider: string | null;
  tokensUsed: number;
  costUsd: number;
  createdAt: string;
}

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: string;
  remaining: {
    runs: number | null;
    tokens: number | null;
    costUsd: number | null;
    concurrentRuns: number | null;
  };
}

export type CreateQuotaConfigInput = z.infer<typeof createQuotaConfigSchema>;
export type UpdateQuotaConfigInput = z.infer<typeof updateQuotaConfigSchema>;
export type RecordUsageInput = z.infer<typeof recordUsageSchema>;
export type CheckQuotaInput = z.infer<typeof checkQuotaSchema>;
