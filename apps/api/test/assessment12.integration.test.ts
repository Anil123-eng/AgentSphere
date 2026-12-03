import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

async function createTwoAgents(
  owner: Awaited<ReturnType<typeof registerOwner>>,
): Promise<{ idA: string; idB: string }> {
  const a = await owner.agent.post('/v1/agents').send({
    name: `Delegator ${randomUUID().slice(0, 6)}`,
    systemPrompt: 'You delegate tasks.',
    status: 'active',
    model: 'gpt-4.1-mini',
  });
  expect(a.status).toBe(201);
  const b = await owner.agent.post('/v1/agents').send({
    name: `Delegatee ${randomUUID().slice(0, 6)}`,
    systemPrompt: 'You receive tasks.',
    status: 'active',
    model: 'gpt-4.1-mini',
  });
  expect(b.status).toBe(201);
  return { idA: a.body.data.id as string, idB: b.body.data.id as string };
}

describe('Assessment 12: multi-agent collaboration', () => {
  it('creates, lists, gets and deletes agent delegations', async () => {
    const owner = await registerOwner(app);
    const { idB } = await createTwoAgents(owner);

    // Create delegation from agent A to agent B
    const created = await owner.agent.post('/v1/agent-delegations').send({
      targetAgentId: idB,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.targetAgentId).toBe(idB);
    expect(created.body.data.targetAgentName).toContain('Delegatee');
    const delegationId = created.body.data.id as string;

    // List delegations
    const listed = await owner.agent.get('/v1/agent-delegations');
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);

    // Get specific delegation
    const fetched = await owner.agent.get(`/v1/agent-delegations/${delegationId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.id).toBe(delegationId);

    // Delete delegation
    const deleted = await owner.agent.delete(`/v1/agent-delegations/${delegationId}`);
    expect(deleted.status).toBe(204);

    const gone = await owner.agent.get(`/v1/agent-delegations/${delegationId}`);
    expect(gone.status).toBe(404);
  });

  it('rejects delegation to non-existent agent', async () => {
    const owner = await registerOwner(app);
    await createTwoAgents(owner);

    const invalid = await owner.agent.post('/v1/agent-delegations').send({
      targetAgentId: '00000000-0000-0000-0000-000000000000',
    });
    expect(invalid.status).toBe(404);
  });

  it('rejects duplicate delegation', async () => {
    const owner = await registerOwner(app);
    const { idB } = await createTwoAgents(owner);

    await owner.agent.post('/v1/agent-delegations').send({ targetAgentId: idB });
    const duplicate = await owner.agent.post('/v1/agent-delegations').send({ targetAgentId: idB });
    expect(duplicate.status).toBe(409);
  });

  it('isolates delegations by organization', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);
    const { idB } = await createTwoAgents(ownerA);

    await ownerA.agent.post('/v1/agent-delegations').send({ targetAgentId: idB });

    const listedB = await ownerB.agent.get('/v1/agent-delegations');
    expect(listedB.status).toBe(200);
    expect(listedB.body.data).toHaveLength(0);
  });
});
