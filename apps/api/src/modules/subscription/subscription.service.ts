import type {
  ChangePlanInput,
  InvoiceLineItem,
  InvoiceListQuery,
  PlanDefinition,
  Subscription,
  SubscriptionEvent,
  SubscriptionInvoice,
  SubscriptionLimitStatus,
  UsageMetricKey,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { getPlanDefinition, isPlan, PLAN_CATALOG, PLAN_ORDER } from './plan-catalog.js';

interface OrganizationRow {
  plan: string;
}

interface UsageTotalRow {
  metric: string;
  total: string;
}

interface LimitRow {
  metric: UsageMetricKey;
  period: 'daily' | 'monthly';
  limitValue: string;
  enabled: boolean;
}

interface InvoiceRow {
  id: string;
  organizationId: string;
  periodStart: Date;
  periodEnd: Date;
  status: SubscriptionInvoice['status'];
  amountCents: string;
  currency: string;
  lineItems: InvoiceLineItem[];
  dueAt: Date | null;
  paidAt: Date | null;
  createdAt: Date;
}

interface SubscriptionEventRow {
  id: string;
  plan: string;
  previousPlan: string | null;
  actorUserId: string | null;
  createdAt: Date;
}

const INVOICE_SELECT = `
  SELECT id, organization_id AS "organizationId", period_start AS "periodStart",
         period_end AS "periodEnd", status, amount_cents::text AS "amountCents",
         currency, line_items AS "lineItems", due_at AS "dueAt", paid_at AS "paidAt",
         created_at AS "createdAt"
  FROM billing_invoices
`;

function mapInvoice(row: InvoiceRow): SubscriptionInvoice {
  return {
    id: row.id,
    organizationId: row.organizationId,
    periodStart: new Date(row.periodStart).toISOString(),
    periodEnd: new Date(row.periodEnd).toISOString(),
    status: row.status,
    amountCents: Number(row.amountCents),
    currency: row.currency,
    lineItems: row.lineItems ?? [],
    dueAt: row.dueAt ? new Date(row.dueAt).toISOString() : null,
    paidAt: row.paidAt ? new Date(row.paidAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

function currentPeriod(): { start: Date; end: Date } {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { start, end };
}

async function readPlan(db: Db, organizationId: string): Promise<string> {
  const result = await db.query<OrganizationRow>(
    'SELECT plan FROM organizations WHERE id = $1',
    [organizationId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Organization not found.');
  return row.plan;
}

async function usageTotals(
  db: Db,
  organizationId: string,
  start: Date,
  end: Date,
): Promise<Map<string, number>> {
  const result = await db.query<UsageTotalRow>(
    `SELECT metric, COALESCE(sum(quantity), 0)::text AS total
     FROM usage_events
     WHERE organization_id = $1 AND occurred_at >= $2 AND occurred_at < $3
     GROUP BY metric`,
    [organizationId, start, end],
  );
  return new Map(result.rows.map((row) => [row.metric, Number(row.total)]));
}

function buildLimitStatuses(
  db: Db,
  organizationId: string,
  plan: PlanDefinition,
  totals: Map<string, number>,
): Promise<SubscriptionLimitStatus[]> {
  const unlimited = plan.limits.unlimited;
  const included: Record<'agent_runs' | 'input_tokens' | 'output_tokens', number> = {
    agent_runs: plan.limits.includedAgentRuns,
    input_tokens: plan.limits.includedInputTokens,
    output_tokens: plan.limits.includedOutputTokens,
  };

  const statuses: SubscriptionLimitStatus[] = (
    ['agent_runs', 'input_tokens', 'output_tokens'] as const
  ).map((metric) => {
    const used = totals.get(metric) ?? 0;
    const limitValue = included[metric];
    return {
      metric,
      period: 'monthly',
      limitValue: unlimited ? 0 : limitValue,
      used,
      percent: unlimited || limitValue === 0
        ? 0
        : Math.min(100, Math.round((used / limitValue) * 100)),
      unlimited,
    };
  });

  // Daily limits configured outside the plan (for example an operator-imposed
  // daily cap) are surfaced unchanged so the UI can show every active limit.
  return db
    .query<LimitRow & { total: string }>(
      `SELECT l.metric, l.period, l.limit_value::text AS "limitValue", l.enabled,
              COALESCE((
                SELECT sum(quantity) FROM usage_events e
                WHERE e.organization_id = l.organization_id AND e.metric = l.metric
                  AND e.occurred_at >= date_trunc(l.period, now())
              ), 0)::text AS total
       FROM usage_limits l
       WHERE l.organization_id = $1 AND l.period = 'daily' AND l.enabled = true
       ORDER BY l.metric ASC`,
      [organizationId],
    )
    .then((result) => {
      for (const row of result.rows) {
        const limitValue = Number(row.limitValue);
        const used = Number(row.total);
        statuses.push({
          metric: row.metric,
          period: 'daily',
          limitValue,
          used,
          percent:
            limitValue === 0 ? 100 : Math.min(100, Math.round((used / limitValue) * 100)),
          unlimited: false,
        });
      }
      return statuses;
    });
}

export async function getSubscription(auth: AuthContext): Promise<Subscription> {
  const plan = await readPlan({ query } as unknown as Db, auth.organizationId);
  const definition = getPlanDefinition(plan);
  const { start, end } = currentPeriod();
  const totals = await usageTotals({ query } as unknown as Db, auth.organizationId, start, end);
  const limits = await buildLimitStatuses(
    { query } as unknown as Db,
    auth.organizationId,
    definition,
    totals,
  );

  return {
    organizationId: auth.organizationId,
    plan: definition.plan,
    planLabel: definition.label,
    monthlyPriceCents: definition.monthlyPriceCents,
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    limits,
    availablePlans: PLAN_ORDER.map((key) => PLAN_CATALOG[key]),
  };
}

// Synchronise the plan-managed monthly usage limits with the organisation's
// plan. Unlimited plans disable the managed limits so the execution service
// does not block runs; finite plans (re)assert the included monthly allowance.
async function syncPlanLimits(
  client: import('pg').PoolClient,
  organizationId: string,
  definition: PlanDefinition,
): Promise<void> {
  const managed: Array<['agent_runs' | 'input_tokens' | 'output_tokens', number]> = [
    ['agent_runs', definition.limits.includedAgentRuns],
    ['input_tokens', definition.limits.includedInputTokens],
    ['output_tokens', definition.limits.includedOutputTokens],
  ];

  for (const [metric, limitValue] of managed) {
    const safeValue = definition.limits.unlimited ? 0 : limitValue;
    await client.query(
      `INSERT INTO usage_limits (organization_id, metric, period, limit_value, enabled)
       VALUES ($1, $2, 'monthly', $3, $4)
       ON CONFLICT (organization_id, metric, period)
       DO UPDATE SET limit_value = EXCLUDED.limit_value,
                     enabled = EXCLUDED.enabled,
                     updated_at = now()`,
      [organizationId, metric, safeValue, !definition.limits.unlimited],
    );
  }
}

export async function changePlan(
  auth: AuthContext,
  input: ChangePlanInput,
  meta: { ip?: string; requestId?: string },
): Promise<Subscription> {
  return withTransaction(async (client) => {
    const previousPlan = await readPlan(client, auth.organizationId);
    if (!isPlan(previousPlan)) {
      throw new AppError(409, 'INVALID_PLAN_STATE', 'The current plan is not recognised.');
    }
    if (previousPlan === input.plan) {
      throw conflict('The organization is already on this plan.');
    }

    const definition = PLAN_CATALOG[input.plan];

    await client.query('UPDATE organizations SET plan = $2 WHERE id = $1', [
      auth.organizationId,
      input.plan,
    ]);
    await syncPlanLimits(client, auth.organizationId, definition);

    await client.query(
      `INSERT INTO subscription_events (organization_id, plan, previous_plan, actor_user_id)
       VALUES ($1, $2, $3, $4)`,
      [auth.organizationId, input.plan, previousPlan, auth.userId],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'subscription.plan.changed',
      resourceType: 'organization',
      resourceId: auth.organizationId,
      metadata: { from: previousPlan, to: input.plan, simulated: true },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    const { start, end } = currentPeriod();
    const totals = await usageTotals(client, auth.organizationId, start, end);
    const limits = await buildLimitStatuses(client, auth.organizationId, definition, totals);

    return {
      organizationId: auth.organizationId,
      plan: definition.plan,
      planLabel: definition.label,
      monthlyPriceCents: definition.monthlyPriceCents,
      periodStart: start.toISOString(),
      periodEnd: end.toISOString(),
      limits,
      availablePlans: PLAN_ORDER.map((key) => PLAN_CATALOG[key]),
    };
  });
}

export async function listSubscriptionEvents(auth: AuthContext): Promise<SubscriptionEvent[]> {
  const result = await query<SubscriptionEventRow>(
    `SELECT id, plan, previous_plan AS "previousPlan", actor_user_id AS "actorUserId",
            created_at AS "createdAt"
     FROM subscription_events
     WHERE organization_id = $1
     ORDER BY created_at DESC, id ASC`,
    [auth.organizationId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    plan: isPlan(row.plan) ? row.plan : 'free',
    previousPlan:
      row.previousPlan && isPlan(row.previousPlan) ? row.previousPlan : null,
    actorUserId: row.actorUserId,
    createdAt: new Date(row.createdAt).toISOString(),
  }));
}

export async function listInvoices(
  auth: AuthContext,
  input: InvoiceListQuery,
): Promise<SubscriptionInvoice[]> {
  const result = await query<InvoiceRow>(
    `${INVOICE_SELECT}
     WHERE organization_id = $1 AND ($2::text IS NULL OR status = $2)
     ORDER BY period_start DESC, created_at DESC`,
    [auth.organizationId, input.status ?? null],
  );
  return result.rows.map(mapInvoice);
}

export async function getInvoice(
  auth: AuthContext,
  invoiceId: string,
): Promise<SubscriptionInvoice> {
  return findInvoice({ query } as unknown as Db, auth.organizationId, invoiceId);
}

async function findInvoice(
  db: Db,
  organizationId: string,
  invoiceId: string,
): Promise<SubscriptionInvoice> {
  const result = await db.query<InvoiceRow>(
    `${INVOICE_SELECT} WHERE organization_id = $1 AND id = $2`,
    [organizationId, invoiceId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Invoice not found.');
  return mapInvoice(row);
}

function buildLineItems(
  definition: PlanDefinition,
  totals: Map<string, number>,
): InvoiceLineItem[] {
  const items: InvoiceLineItem[] = [
    {
      description: `${definition.label} plan subscription`,
      quantity: 1,
      unitCents: definition.monthlyPriceCents,
      amountCents: definition.monthlyPriceCents,
    },
  ];

  if (definition.limits.unlimited) return items;

  const { limits } = definition;

  const runOverage = Math.max(0, (totals.get('agent_runs') ?? 0) - limits.includedAgentRuns);
  if (runOverage > 0) {
    items.push({
      description: 'Additional agent runs',
      quantity: runOverage,
      unitCents: limits.overageAgentRunCents,
      amountCents: runOverage * limits.overageAgentRunCents,
    });
  }

  const inputOverageUnits = Math.max(
    0,
    Math.ceil(((totals.get('input_tokens') ?? 0) - limits.includedInputTokens) / 1000),
  );
  if (inputOverageUnits > 0) {
    items.push({
      description: 'Additional input tokens (per 1k)',
      quantity: inputOverageUnits,
      unitCents: limits.overageInputTokenCentsPer1k,
      amountCents: inputOverageUnits * limits.overageInputTokenCentsPer1k,
    });
  }

  const outputOverageUnits = Math.max(
    0,
    Math.ceil(((totals.get('output_tokens') ?? 0) - limits.includedOutputTokens) / 1000),
  );
  if (outputOverageUnits > 0) {
    items.push({
      description: 'Additional output tokens (per 1k)',
      quantity: outputOverageUnits,
      unitCents: limits.overageOutputTokenCentsPer1k,
      amountCents: outputOverageUnits * limits.overageOutputTokenCentsPer1k,
    });
  }

  return items;
}

export async function generateInvoice(
  auth: AuthContext,
  meta: { ip?: string; requestId?: string },
): Promise<SubscriptionInvoice> {
  return withTransaction(async (client) => {
    const plan = await readPlan(client, auth.organizationId);
    const definition = getPlanDefinition(plan);
    const { start, end } = currentPeriod();

    const existing = await client.query<{ id: string }>(
      `SELECT id FROM billing_invoices
       WHERE organization_id = $1 AND period_start = $2 AND period_end = $3`,
      [auth.organizationId, start, end],
    );
    if (existing.rows[0]) {
      throw conflict('An invoice for the current period has already been generated.');
    }

    const totals = await usageTotals(client, auth.organizationId, start, end);
    const lineItems = buildLineItems(definition, totals);
    const amountCents = lineItems.reduce((sum, item) => sum + item.amountCents, 0);
    const dueAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO billing_invoices
         (organization_id, period_start, period_end, status, amount_cents, currency,
          line_items, due_at)
       VALUES ($1, $2, $3, 'open', $4, 'USD', $5::jsonb, $6)
       RETURNING id`,
      [
        auth.organizationId,
        start,
        end,
        amountCents,
        JSON.stringify(lineItems),
        dueAt,
      ],
    );
    const invoiceId = inserted.rows[0]!.id;

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'subscription.invoice.generated',
      resourceType: 'billing_invoice',
      resourceId: invoiceId,
      metadata: { plan: definition.plan, amountCents, simulated: true },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return findInvoice(client, auth.organizationId, invoiceId);
  });
}

export async function payInvoice(
  auth: AuthContext,
  invoiceId: string,
  meta: { ip?: string; requestId?: string },
): Promise<SubscriptionInvoice> {
  return withTransaction(async (client) => {
    const current = await client.query<InvoiceRow>(
      `${INVOICE_SELECT} WHERE organization_id = $1 AND id = $2 FOR UPDATE`,
      [auth.organizationId, invoiceId],
    );
    const row = current.rows[0];
    if (!row) throw notFound('Invoice not found.');
    if (row.status !== 'open' && row.status !== 'past_due') {
      throw conflict(`An invoice in status "${row.status}" cannot be paid.`);
    }

    await client.query(
      `UPDATE billing_invoices
       SET status = 'paid', paid_at = now(), updated_at = now()
       WHERE organization_id = $1 AND id = $2`,
      [auth.organizationId, invoiceId],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'subscription.invoice.paid',
      resourceType: 'billing_invoice',
      resourceId: invoiceId,
      metadata: { amountCents: Number(row.amountCents), simulated: true },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return findInvoice(client, auth.organizationId, invoiceId);
  });
}