import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { query } from '../src/db/client.js';
import { registerOwner } from './helpers.js';

const app = createApp();

async function addMember(
  owner: Awaited<ReturnType<typeof registerOwner>>,
  role: 'builder' | 'operator' | 'auditor',
): Promise<request.Agent> {
  const suffix = randomUUID().slice(0, 8);
  const email = `member-${role}-${suffix}@example.test`;
  const password = 'CorrectHorse9!';
  const created = await request(app).post('/v1/auth/register').send({
    email,
    password,
    displayName: `${role} ${suffix}`,
    organizationName: `Member org ${suffix}`,
    organizationSlug: `member-org-${suffix}`,
  });
  expect(created.status).toBe(201);

  await query(
    `INSERT INTO memberships (organization_id, user_id, role) VALUES ($1, $2, $3)`,
    [owner.session.organization.id, created.body.data.user.id, role],
  );

  const http = request.agent(app);
  const login = await http.post('/v1/auth/login').send({
    email,
    password,
    organizationSlug: owner.session.organization.slug,
  });
  expect(login.status).toBe(200);
  return http;
}

describe('Assessment 02: subscription and usage simulation', () => {
  it('returns the current plan with available plans and enforces owner-only plan changes', async () => {
    const owner = await registerOwner(app);

    const current = await owner.agent.get('/v1/subscription');
    expect(current.status).toBe(200);
    expect(current.body.data.plan).toBe('free');
    expect(current.body.data.availablePlans.map((p: { plan: string }) => p.plan)).toEqual([
      'free',
      'pro',
      'enterprise',
    ]);
    expect(current.body.data.limits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ metric: 'agent_runs', period: 'monthly', unlimited: false }),
      ]),
    );

    const builder = await addMember(owner, 'builder');
    const denied = await builder.post('/v1/subscription/plan').send({ plan: 'pro' });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');

    const changed = await owner.agent.post('/v1/subscription/plan').send({ plan: 'pro' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.plan).toBe('pro');
    expect(changed.body.data.monthlyPriceCents).toBe(4900);

    // The plan change must be enforced in the database, not just the response.
    const limits = await query<{ metric: string; limit_value: string; enabled: boolean }>(
      `SELECT metric, limit_value::text AS limit_value, enabled FROM usage_limits
       WHERE organization_id = $1 AND period = 'monthly' AND metric = 'agent_runs'`,
      [owner.session.organization.id],
    );
    expect(limits.rows[0]?.limit_value).toBe('10000');
    expect(limits.rows[0]?.enabled).toBe(true);

    const events = await owner.agent.get('/v1/subscription/events');
    expect(events.status).toBe(200);
    expect(events.body.data[0]).toEqual(
      expect.objectContaining({ plan: 'pro', previousPlan: 'free' }),
    );
  });

  it('rejects invalid and no-op plan changes with safe errors', async () => {
    const owner = await registerOwner(app);

    const invalid = await owner.agent.post('/v1/subscription/plan').send({ plan: 'platinum' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const noOp = await owner.agent.post('/v1/subscription/plan').send({ plan: 'free' });
    expect(noOp.status).toBe(409);
    expect(noOp.body.error.code).toBe('CONFLICT');
  });

  it('generates an open invoice from usage, blocks duplicates and double payment, and records payment', async () => {
    const owner = await registerOwner(app);
    const organizationId = owner.session.organization.id;

    // Simulate overage usage for the current month so the invoice has line items.
    await query(
      `INSERT INTO usage_events (organization_id, metric, quantity)
       VALUES ($1, 'agent_runs', 150), ($1, 'input_tokens', 2000000), ($1, 'output_tokens', 600000)`,
      [organizationId],
    );

    const generated = await owner.agent.post('/v1/subscription/invoices');
    expect(generated.status).toBe(201);
    expect(generated.body.data.status).toBe('open');
    expect(generated.body.data.currency).toBe('USD');
    const descriptions = generated.body.data.lineItems.map(
      (item: { description: string }) => item.description,
    );
    expect(descriptions).toContain('Free plan subscription');
    expect(descriptions).toContain('Additional agent runs');
    expect(generated.body.data.amountCents).toBeGreaterThan(0);
    const invoiceId = generated.body.data.id as string;

    const duplicate = await owner.agent.post('/v1/subscription/invoices');
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');

    const otherTenant = await registerOwner(app);
    const hidden = await otherTenant.agent.get(`/v1/subscription/invoices/${invoiceId}`);
    expect(hidden.status).toBe(404);

    const paid = await owner.agent.post(`/v1/subscription/invoices/${invoiceId}/pay`);
    expect(paid.status).toBe(200);
    expect(paid.body.data.status).toBe('paid');
    expect(paid.body.data.paidAt).not.toBeNull();

    const doublePay = await owner.agent.post(`/v1/subscription/invoices/${invoiceId}/pay`);
    expect(doublePay.status).toBe(409);
    expect(doublePay.body.error.code).toBe('CONFLICT');

    const list = await owner.agent.get('/v1/subscription/invoices?status=paid');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].id).toBe(invoiceId);
  });

  it('rejects a non-owner attempting to generate or pay an invoice', async () => {
    const owner = await registerOwner(app);
    const operator = await addMember(owner, 'operator');

    const generate = await operator.post('/v1/subscription/invoices');
    expect(generate.status).toBe(403);

    const generated = await owner.agent.post('/v1/subscription/invoices');
    expect(generated.status).toBe(201);
    const pay = await operator.post(
      `/v1/subscription/invoices/${generated.body.data.id}/pay`,
    );
    expect(pay.status).toBe(403);
  });
});