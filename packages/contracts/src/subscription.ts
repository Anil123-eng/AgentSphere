import { z } from 'zod';
import { uuidSchema } from './common.js';

export const subscriptionPlanSchema = z.enum(['free', 'pro', 'enterprise']);

export const changePlanSchema = z
  .object({
    plan: subscriptionPlanSchema,
  })
  .strict();

export const invoiceParamSchema = z.object({ id: uuidSchema });

export const invoiceListQuerySchema = z.object({
  status: z.enum(['draft', 'open', 'paid', 'void', 'past_due']).optional(),
});

export type SubscriptionPlan = z.infer<typeof subscriptionPlanSchema>;
export type ChangePlanInput = z.infer<typeof changePlanSchema>;
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;

export type UsageMetricKey = 'input_tokens' | 'output_tokens' | 'agent_runs' | 'cost_micros';

export interface PlanLimits {
  includedAgentRuns: number;
  includedInputTokens: number;
  includedOutputTokens: number;
  overageAgentRunCents: number;
  overageInputTokenCentsPer1k: number;
  overageOutputTokenCentsPer1k: number;
  unlimited: boolean;
}

export interface PlanDefinition {
  plan: SubscriptionPlan;
  label: string;
  monthlyPriceCents: number;
  description: string;
  limits: PlanLimits;
}

export interface SubscriptionLimitStatus {
  metric: UsageMetricKey;
  period: 'daily' | 'monthly';
  limitValue: number;
  used: number;
  percent: number;
  unlimited: boolean;
}

export interface Subscription {
  organizationId: string;
  plan: SubscriptionPlan;
  planLabel: string;
  monthlyPriceCents: number;
  periodStart: string;
  periodEnd: string;
  limits: SubscriptionLimitStatus[];
  availablePlans: PlanDefinition[];
}

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitCents: number;
  amountCents: number;
}

export interface SubscriptionInvoice {
  id: string;
  organizationId: string;
  periodStart: string;
  periodEnd: string;
  status: 'draft' | 'open' | 'paid' | 'void' | 'past_due';
  amountCents: number;
  currency: string;
  lineItems: InvoiceLineItem[];
  dueAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface SubscriptionEvent {
  id: string;
  plan: SubscriptionPlan;
  previousPlan: SubscriptionPlan | null;
  actorUserId: string | null;
  createdAt: string;
}