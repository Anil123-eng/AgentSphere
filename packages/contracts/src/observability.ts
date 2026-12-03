import { z } from 'zod';
import { uuidSchema } from './common.js';
import { paginationQuerySchema } from './common.js';

export const traceEventListQuerySchema = paginationQuerySchema.extend({
  agentRunId: uuidSchema.optional(),
  eventType: z.string().trim().max(100).optional(),
});

export const providerCallListQuerySchema = paginationQuerySchema.extend({
  agentRunId: uuidSchema.optional(),
  provider: z.string().trim().max(100).optional(),
  status: z.enum(['succeeded', 'failed', 'timeout']).optional(),
});

export const observabilitySummarySchema = z.object({
  period: z.enum(['hour', 'day', 'week', 'month']).default('day'),
});

export interface TraceEventListItem {
  id: string;
  sequence: number;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ProviderCallListItem {
  id: string;
  provider: string;
  model: string;
  status: 'succeeded' | 'failed' | 'timeout';
  latencyMs: number | null;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  createdAt: string;
}

export interface ObservabilitySummary {
  period: string;
  totalAgentRuns: number;
  successfulAgentRuns: number;
  failedAgentRuns: number;
  totalProviderCalls: number;
  totalCostMicros: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  byProvider: Array<{
    provider: string;
    calls: number;
    costMicros: number;
  }>;
}

export type TraceEventListQuery = z.infer<typeof traceEventListQuerySchema>;
export type ProviderCallListQuery = z.infer<typeof providerCallListQuerySchema>;
export type ObservabilitySummaryInput = z.infer<typeof observabilitySummarySchema>;
