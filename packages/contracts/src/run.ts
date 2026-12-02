import { z } from 'zod';
import { uuidSchema } from './common.js';

export const runStatusSchema = z.enum([
  'queued',
  'running',
  'waiting_approval',
  'succeeded',
  'failed',
  'cancelled',
]);

export const startAgentRunSchema = z.object({
  message: z.string().trim().min(1, 'Enter a message').max(10_000),
  variables: z.record(z.string(), z.string()).default({}),
  toolId: uuidSchema.optional(),
});

export const agentRunListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  agentId: uuidSchema.optional(),
});

export const agentRunParamSchema = z.object({ id: uuidSchema });

export const workflowRunParamSchema = z.object({ id: uuidSchema });

export interface AgentRun {
  id: string;
  agentId: string;
  agentName: string;
  workflowRunId: string | null;
  source: 'manual' | 'workflow';
  status: z.infer<typeof runStatusSchema>;
  input: { message?: string; variables?: Record<string, string>; toolId?: string };
  output: { text?: string; citations?: string[]; simulated?: boolean } | null;
  usageInputTokens: number;
  usageOutputTokens: number;
  costMicros: number;
  traceId: string;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface TraceEvent {
  id: string;
  sequence: number;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ProviderCall {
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

export interface AgentRunDetail {
  run: AgentRun;
  traces: TraceEvent[];
  providerCalls: ProviderCall[];
}

export interface WorkflowStepRun {
  id: string;
  workflowStepId: string;
  name: string;
  type: string;
  status: z.infer<typeof runStatusSchema> | 'skipped';
  position: number;
  output: Record<string, unknown> | null;
  errorMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface WorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  status: z.infer<typeof runStatusSchema>;
  input: { message?: string };
  output: { summary?: string; simulated?: boolean } | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface WorkflowRunDetail {
  run: WorkflowRun;
  steps: WorkflowStepRun[];
  agentRunIds: string[];
}

export type UsageMetric = 'input_tokens' | 'output_tokens' | 'agent_runs' | 'cost_micros';

export interface UsageLimitStatus {
  metric: UsageMetric;
  period: 'daily' | 'monthly';
  limitValue: number;
  used: number;
  percent: number;
}

export interface UsageDayPoint {
  date: string;
  inputTokens: number;
  outputTokens: number;
  agentRuns: number;
  costMicros: number;
}

export interface UsageSummary {
  periodStart: string;
  periodEnd: string;
  totals: {
    inputTokens: number;
    outputTokens: number;
    agentRuns: number;
    costMicros: number;
  };
  limits: UsageLimitStatus[];
  daily: UsageDayPoint[];
}

export type StartAgentRunInput = z.infer<typeof startAgentRunSchema>;
export type AgentRunListQuery = z.infer<typeof agentRunListQuerySchema>;
