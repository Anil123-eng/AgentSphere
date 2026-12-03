import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

async function createAgentAndTool(owner: Awaited<ReturnType<typeof registerOwner>>) {
  const agent = await owner.agent.post('/v1/agents').send({
    name: `Orch agent ${randomUUID().slice(0, 6)}`,
    systemPrompt: 'You are a helpful assistant.',
    status: 'active',
    model: 'gpt-4.1-mini',
  });
  expect(agent.status).toBe(201);
  const agentId = agent.body.data.id as string;

  const tool = await owner.agent.post('/v1/tools').send({
    name: 'Ticket lookup',
    kind: 'builtin',
  });
  expect(tool.status).toBe(201);

  return { agentId, toolId: tool.body.data.id as string };
}

describe('Assessment 07: agent orchestration engine', () => {
  it('executes a workflow with step-level timeout configuration', async () => {
    const owner = await registerOwner(app);
    const { agentId, toolId } = await createAgentAndTool(owner);

    const created = await owner.agent.post('/v1/workflows').send({
      name: 'Timeout workflow',
      status: 'active',
      steps: [
        {
          name: 'Draft answer',
          type: 'agent',
          config: { agentId, timeoutSeconds: 30 },
        },
        {
          name: 'Lookup ticket',
          type: 'tool',
          config: { toolId, timeoutSeconds: 10 },
        },
      ],
    });
    expect(created.status).toBe(201);
    expect(created.body.data.steps[0].config.timeoutSeconds).toBe(30);
    expect(created.body.data.steps[1].config.timeoutSeconds).toBe(10);

    const run = await owner.agent.post(
      `/v1/workflows/${created.body.data.id}/runs`,
    ).send({ message: 'Test timeout config' });
    expect(run.status).toBe(201);
    expect(run.body.data.run.status).toBe('succeeded');
    expect(run.body.data.steps).toHaveLength(2);
    expect(run.body.data.steps[0].status).toBe('succeeded');
    expect(run.body.data.steps[1].status).toBe('succeeded');
  });

  it('cancels a waiting-approval workflow run', async () => {
    const owner = await registerOwner(app);
    const { agentId } = await createAgentAndTool(owner);

    const created = await owner.agent.post('/v1/workflows').send({
      name: 'Cancellable workflow',
      status: 'active',
      steps: [
        { name: 'Step 1', type: 'agent', config: { agentId } },
        { name: 'Step 2', type: 'approval', config: { title: 'Review' } },
      ],
    });
    expect(created.status).toBe(201);

    const run = await owner.agent.post(
      `/v1/workflows/${created.body.data.id}/runs`,
    ).send({ message: 'To be cancelled' });
    expect(run.status).toBe(201);
    expect(run.body.data.run.status).toBe('waiting_approval');

    const cancelled = await owner.agent.post(
      `/v1/workflow-runs/${run.body.data.run.id}/cancel`,
    ).send({ reason: 'No longer needed' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.run.status).toBe('cancelled');

    const waitingStep = cancelled.body.data.steps.find(
      (s: { name: string; status: string }) => s.name === 'Step 2',
    );
    expect(waitingStep.status).toBe('cancelled');
  });

  it('rejects cancellation of a finished workflow run', async () => {
    const owner = await registerOwner(app);
    const { agentId } = await createAgentAndTool(owner);

    const created = await owner.agent.post('/v1/workflows').send({
      name: 'Finishing workflow',
      status: 'active',
      steps: [{ name: 'Only step', type: 'agent', config: { agentId } }],
    });
    expect(created.status).toBe(201);

    const run = await owner.agent.post(
      `/v1/workflows/${created.body.data.id}/runs`,
    ).send({ message: 'Will succeed' });
    expect(run.status).toBe(201);
    expect(run.body.data.run.status).toBe('succeeded');

    const cancelled = await owner.agent.post(
      `/v1/workflow-runs/${run.body.data.run.id}/cancel`,
    );
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.error.code).toBe('WORKFLOW_NOT_CANCELLABLE');
  });

  it('rejects cancellation of a non-existent workflow run', async () => {
    const owner = await registerOwner(app);
    const cancelled = await owner.agent.post(
      `/v1/workflow-runs/${randomUUID()}/cancel`,
    );
    expect(cancelled.status).toBe(404);
  });

  it('supports idempotent workflow run submission', async () => {
    const owner = await registerOwner(app);
    const { agentId } = await createAgentAndTool(owner);

    const created = await owner.agent.post('/v1/workflows').send({
      name: 'Idempotent workflow',
      status: 'active',
      steps: [{ name: 'Only step', type: 'agent', config: { agentId } }],
    });
    expect(created.status).toBe(201);
    const workflowId = created.body.data.id as string;

    const key = `idem-${randomUUID()}`;
    const first = await owner.agent
      .post(`/v1/workflows/${workflowId}/runs`)
      .set('Idempotency-Key', key)
      .send({ message: 'Idempotent run' });
    expect(first.status).toBe(201);

    const second = await owner.agent
      .post(`/v1/workflows/${workflowId}/runs`)
      .set('Idempotency-Key', key)
      .send({ message: 'Idempotent run' });
    expect(second.status).toBe(200);
    expect(second.body.data.run.id).toBe(first.body.data.run.id);

    const differentBody = await owner.agent
      .post(`/v1/workflows/${workflowId}/runs`)
      .set('Idempotency-Key', key)
      .send({ message: 'Different message' });
    expect(differentBody.status).toBe(409);
    expect(differentBody.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('keeps tenants isolated for workflow cancellation', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);
    const { agentId } = await createAgentAndTool(ownerA);

    const created = await ownerA.agent.post('/v1/workflows').send({
      name: 'Tenant A workflow',
      status: 'active',
      steps: [{ name: 'Step', type: 'agent', config: { agentId } }],
    });
    expect(created.status).toBe(201);

    const run = await ownerA.agent.post(
      `/v1/workflows/${created.body.data.id}/runs`,
    ).send({ message: 'Tenant A run' });
    expect(run.status).toBe(201);

    const cancelled = await ownerB.agent.post(
      `/v1/workflow-runs/${run.body.data.run.id}/cancel`,
    );
    expect(cancelled.status).toBe(404);
  });
});
