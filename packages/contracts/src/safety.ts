import { z } from 'zod';
import { uuidSchema } from './common.js';

export const circuitBreakerStateSchema = z.enum(['closed', 'open', 'half_open']);

export const circuitBreakerConfigSchema = z
  .object({
    providerId: uuidSchema,
    failureThreshold: z.number().int().min(1).max(100).default(5),
    recoveryTimeoutSeconds: z.number().int().min(1).max(86400).default(300),
  })
  .strict();

export const circuitBreakerParamSchema = z.object({ providerId: uuidSchema });

export const recordCircuitBreakerEventSchema = z
  .object({
    providerId: uuidSchema.optional(),
    success: z.boolean().default(false),
  })
  .strict();

export const executionGuardSchema = z
  .object({
    workflowRunId: uuidSchema,
    maxSteps: z.number().int().min(1).max(1000).default(50),
    maxDurationSeconds: z.number().int().min(1).max(86400).default(3600),
    maxCostUsd: z.number().nonnegative().optional(),
  })
  .strict();

export const executionGuardParamSchema = z.object({ id: uuidSchema });

export const checkExecutionSchema = z
  .object({
    workflowRunId: uuidSchema,
    stepIncrement: z.number().int().min(0).default(1),
    durationSeconds: z.number().int().min(0).default(0),
    costUsd: z.number().nonnegative().default(0),
  })
  .strict();

export const recordIncidentSchema = z
  .object({
    organizationId: uuidSchema,
    type: z.enum([
      'cost_spike',
      'runaway_loop',
      'provider_outage',
      'cross_tenant_access',
      'incorrect_tool_execution',
    ]),
    severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
    description: z.string().trim().min(1).max(2000),
    relatedRunId: uuidSchema.optional(),
    relatedProviderId: uuidSchema.optional(),
  })
  .strict();

export const incidentParamSchema = z.object({ id: uuidSchema });

export interface CircuitBreaker {
  id: string;
  providerId: string;
  state: 'closed' | 'open' | 'half_open';
  failureCount: number;
  successCount: number;
  nextRetryAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionGuard {
  id: string;
  workflowRunId: string;
  maxSteps: number;
  maxDurationSeconds: number;
  maxCostUsd: number | null;
  stepsUsed: number;
  durationSeconds: number;
  costUsd: number;
  status: 'active' | 'stopped' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface Incident {
  id: string;
  organizationId: string;
  type: 'cost_spike' | 'runaway_loop' | 'provider_outage' | 'cross_tenant_access' | 'incorrect_tool_execution';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  relatedRunId: string | null;
  relatedProviderId: string | null;
  detectedAt: string;
  resolvedAt: string | null;
  resolution: string | null;
}

export interface SafetyCheckResult {
  allowed: boolean;
  reason?: string;
  breakerState?: 'closed' | 'open' | 'half_open';
}

export type CircuitBreakerConfigInput = z.infer<typeof circuitBreakerConfigSchema>;
export type RecordCircuitBreakerEventInput = z.infer<typeof recordCircuitBreakerEventSchema>;
export type ExecutionGuardInput = z.infer<typeof executionGuardSchema>;
export type CheckExecutionInput = z.infer<typeof checkExecutionSchema>;
export type RecordIncidentInput = z.infer<typeof recordIncidentSchema>;
