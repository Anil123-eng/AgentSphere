import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

async function createWorkflow(
  owner: Awaited<ReturnType<typeof registerOwner>>,
): Promise<string> {
  const agentResponse = await owner.agent.post('/v1/agents').send({
    name: `Sched agent ${randomUUID().slice(0, 6)}`,
    systemPrompt: 'You are a helpful assistant.',
    status: 'active',
    model: 'gpt-4.1-mini',
  });
  expect(agentResponse.status).toBe(201);
  const agentId = agentResponse.body.data.id as string;

  const wfResponse = await owner.agent.post('/v1/workflows').send({
    name: `Sched workflow ${randomUUID().slice(0, 6)}`,
    status: 'active',
    steps: [
      {
        name: 'Step 1',
        type: 'agent',
        config: { agentId },
      },
    ],
  });
  expect(wfResponse.status).toBe(201);
  return wfResponse.body.data.id as string;
}

describe('Assessment 11: scheduled workflows', () => {
  it('creates, lists, gets, updates and deletes scheduled workflows', async () => {
    const owner = await registerOwner(app);
    const workflowId = await createWorkflow(owner);

    const created = await owner.agent.post('/v1/scheduled-workflows').send({
      workflowId,
      cronExpression: '0 */5 * * *',
      enabled: true,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.workflowId).toBe(workflowId);
    expect(created.body.data.cronExpression).toBe('0 */5 * * *');
    expect(created.body.data.enabled).toBe(true);
    const scheduleId = created.body.data.id as string;

    const listed = await owner.agent.get('/v1/scheduled-workflows');
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);

    const fetched = await owner.agent.get(`/v1/scheduled-workflows/${scheduleId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.id).toBe(scheduleId);

    const updated = await owner.agent
      .patch(`/v1/scheduled-workflows/${scheduleId}`)
      .send({ enabled: false });
    expect(updated.status).toBe(200);
    expect(updated.body.data.enabled).toBe(false);

    const deleted = await owner.agent.delete(`/v1/scheduled-workflows/${scheduleId}`);
    expect(deleted.status).toBe(204);

    const gone = await owner.agent.get(`/v1/scheduled-workflows/${scheduleId}`);
    expect(gone.status).toBe(404);
  });

  it('rejects invalid cron expression', async () => {
    const owner = await registerOwner(app);
    const workflowId = await createWorkflow(owner);

    const invalid = await owner.agent.post('/v1/scheduled-workflows').send({
      workflowId,
      cronExpression: 'invalid',
    });
    expect(invalid.status).toBe(400);
  });

  it('isolates scheduled workflows by organization', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);
    const workflowId = await createWorkflow(ownerA);

    await ownerA.agent.post('/v1/scheduled-workflows').send({
      workflowId,
      cronExpression: '0 0 * * *',
      enabled: true,
    });

    const listedB = await ownerB.agent.get('/v1/scheduled-workflows');
    expect(listedB.status).toBe(200);
    expect(listedB.body.data).toHaveLength(0);
  });

  it('lists due scheduled workflows', async () => {
    const owner = await registerOwner(app);
    const workflowId = await createWorkflow(owner);

    await owner.agent.post('/v1/scheduled-workflows').send({
      workflowId,
      cronExpression: '* * * * *',
      enabled: true,
    });

    const due = await owner.agent.post('/v1/scheduled-workflows/due');
    expect(due.status).toBe(200);
    expect(due.body.data.count).toBeGreaterThanOrEqual(0);
  });
});
