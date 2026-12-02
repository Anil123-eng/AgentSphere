import type { PlanDefinition, SubscriptionPlan } from '@agentsphere/contracts';

// Central plan catalog. These values are the single source of truth for the
// simulated subscription business rules: the monthly price, what each plan
// includes, and the overage rates applied when a tenant exceeds its allowance.
// The API layer never trusts plan limits supplied by the client.
export const PLAN_CATALOG: Record<SubscriptionPlan, PlanDefinition> = {
  free: {
    plan: 'free',
    label: 'Free',
    monthlyPriceCents: 0,
    description: 'For evaluation and side projects. Includes a small monthly allowance.',
    limits: {
      includedAgentRuns: 100,
      includedInputTokens: 1_000_000,
      includedOutputTokens: 500_000,
      overageAgentRunCents: 5,
      overageInputTokenCentsPer1k: 20,
      overageOutputTokenCentsPer1k: 60,
      unlimited: false,
    },
  },
  pro: {
    plan: 'pro',
    label: 'Pro',
    monthlyPriceCents: 4_900,
    description: 'For growing teams that need higher throughput and generous allowances.',
    limits: {
      includedAgentRuns: 10_000,
      includedInputTokens: 50_000_000,
      includedOutputTokens: 20_000_000,
      overageAgentRunCents: 2,
      overageInputTokenCentsPer1k: 10,
      overageOutputTokenCentsPer1k: 30,
      unlimited: false,
    },
  },
  enterprise: {
    plan: 'enterprise',
    label: 'Enterprise',
    monthlyPriceCents: 0,
    description: 'Custom contract with effectively unlimited usage and no overage billing.',
    limits: {
      includedAgentRuns: Number.MAX_SAFE_INTEGER,
      includedInputTokens: Number.MAX_SAFE_INTEGER,
      includedOutputTokens: Number.MAX_SAFE_INTEGER,
      overageAgentRunCents: 0,
      overageInputTokenCentsPer1k: 0,
      overageOutputTokenCentsPer1k: 0,
      unlimited: true,
    },
  },
};

export const PLAN_ORDER: SubscriptionPlan[] = ['free', 'pro', 'enterprise'];

export function isPlan(value: string): value is SubscriptionPlan {
  return value === 'free' || value === 'pro' || value === 'enterprise';
}

export function getPlanDefinition(plan: string): PlanDefinition {
  return isPlan(plan) ? PLAN_CATALOG[plan] : PLAN_CATALOG.free;
}