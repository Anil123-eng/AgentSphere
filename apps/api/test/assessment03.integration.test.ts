import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { query } from '../src/db/client.js';
import { registerOwner } from './helpers.js';

const app = createApp();

async function createAgent(owner: Awaited<ReturnType<typeof registerOwner>>): Promise<string> {
  const response = await owner.agent.post('/v1/agents').send({
    name: `A03 agent ${randomUUID().slice(0, 6)}`,
    systemPrompt: 'You are a grounded assistant for {{company}}.',
    status: 'active',
    model: 'gpt-4.1-mini',
  });
  expect(response.status).toBe(201);
  return response.body.data.id as string;
}

async function startApprovalWorkflow(
  owner: Awaited<ReturnType<typeof registerOwner>>,
): Promise<{ workflowId: string; runId: string }> {
  const agentId = await createAgent(owner);
  const created = await owner.agent.post('/v1/workflows').send({
    name: `Approval flow ${randomUUID().slice(0, 6)}`,
    status: 'active',
    steps: [
      { name: 'Draft', type: 'agent', config: { agentId, message: 'Draft an answer' } },
      { name: 'Review', type: 'approval', config: { title: 'Manager review' } },
    ],
  });
  expect(created.status).toBe(201);
  const run = await owner.agent.post(`/v1/workflows/${created.body.data.id}/runs`).send({
    message: 'Customer wants a refund.',
  });
  expect(run.status).toBe(201);
  expect(run.body.data.run.status).toBe('waiting_approval');
  return { workflowId: created.body.data.id, runId: run.body.data.run.id };
}

describe('Assessment 03: approvals, idempotency and data integrity', () => {
  it('approves a pending approval, transitions the run and records an event', async () => {
    const owner = await registerOwner(app);
    const { runId } = await startApprovalWorkflow(owner);

    const list = await owner.agent.get('/v1/approvals?status=pending');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    const approvalId = list.body.data[0].id as string;

    const decided = await owner.agent
      .post(`/v1/approvals/${approvalId}/decision`)
      .send({ decision: 'approved', note: 'Looks good' });
    expect(decided.status).toBe(200);
    expect(decided.body.data.status).toBe('approved');
    expect(decided.body.data.decidedBy).toBeTruthy();

    const workflowRun = await query<{ status: string }>(
      'SELECT status FROM workflow_runs WHERE organization_id = $1 AND id = $2',
      [owner.session.organization.id, runId],
    );
    expect(workflowRun.rows[0]?.status).toBe('succeeded');

    const events = await owner.agent.get(`/v1/approvals/${approvalId}/events`);
    expect(events.status).toBe(200);
    expect(events.body.data.map((e: { eventType: string }) => e.eventType)).toContain('approved');

    const doubleDecision = await owner.agent
      .post(`/v1/approvals/${approvalId}/decision`)
      .send({ decision: 'rejected' });
    expect(doubleDecision.status).toBe(409);
    expect(doubleDecision.body.error.code).toBe('CONFLICT');
  });

  it('rejects a pending approval and cancels the run', async () => {
    const owner = await registerOwner(app);
    const { runId } = await startApprovalWorkflow(owner);

    const list = await owner.agent.get('/v1/approvals?status=pending');
    const approvalId = list.body.data[0].id as string;

    const decided = await owner.agent
      .post(`/v1/approvals/${approvalId}/decision`)
      .send({ decision: 'rejected', note: 'Needs rework' });
    expect(decided.status).toBe(200);
    expect(decided.body.data.status).toBe('rejected');

    const workflowRun = await query<{ status: string }>(
      'SELECT status FROM workflow_runs WHERE organization_id = $1 AND id = $2',
      [owner.session.organization.id, runId],
    );
    expect(workflowRun.rows[0]?.status).toBe('cancelled');
  });

  it('validates input, enforces role and isolates tenants for approvals', async () => {
    const owner = await registerOwner(app);
    await startApprovalWorkflow(owner);
    const list = await owner.agent.get('/v1/approvals?status=pending');
    const approvalId = list.body.data[0].id as string;

    const invalid = await owner.agent
      .post(`/v1/approvals/${approvalId}/decision`)
      .send({ decision: 'maybe' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const suffix = randomUUID().slice(0, 8);
    const outsider = await request(app).post('/v1/auth/register').send({
      email: `a03-outsider-${suffix}@example.test`,
      password: 'CorrectHorse9!',
      displayName: 'Outsider',
      organizationName: `A03 outsider ${suffix}`,
      organizationSlug: `a03-outsider-${suffix}`,
    });
    const outsiderHttp = request.agent(app);
    await outsiderHttp.post('/v1/auth/login').send({
      email: `a03-outsider-${suffix}@example.test`,
      password: 'CorrectHorse9!',
      organizationSlug: `a03-outsider-${suffix}`,
    });
    const hidden = await outsiderHttp.get(`/v1/approvals/${approvalId}`);
    expect(hidden.status).toBe(404);
    void outsider;
  });

  it('replays an idempotent run and rejects key reuse with a different body', async () => {
    const owner = await registerOwner(app);
    const agentId = await createAgent(owner);
    const key = `run-${randomUUID()}`;

    const first = await owner.agent
      .post(`/v1/agents/${agentId}/runs`)
      .set('Idempotency-Key', key)
      .send({ message: 'Summarize the policy.', variables: { company: 'Acme' } });
    expect(first.status).toBe(201);
    const runId = first.body.data.run.id as string;

    const replay = await owner.agent
      .post(`/v1/agents/${agentId}/runs`)
      .set('Idempotency-Key', key)
      .send({ message: 'Summarize the policy.', variables: { company: 'Acme' } });
    expect(replay.status).toBe(200);
    expect(replay.body.data.run.id).toBe(runId);

    const count = await query<{ count: string }>(
      'SELECT count(*)::text AS count FROM agent_runs WHERE organization_id = $1 AND agent_id = $2',
      [owner.session.organization.id, agentId],
    );
    expect(count.rows[0]?.count).toBe('1');

    const reused = await owner.agent
      .post(`/v1/agents/${agentId}/runs`)
      .set('Idempotency-Key', key)
      .send({ message: 'A different message entirely.' });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });
});