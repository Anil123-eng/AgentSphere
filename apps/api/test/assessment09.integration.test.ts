import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

async function createAgentAndRun(owner: Awaited<ReturnType<typeof registerOwner>>) {
  const agentResponse = await owner.agent.post('/v1/agents').send({
    name: `Obs agent ${randomUUID().slice(0, 6)}`,
    systemPrompt: 'You are a helpful assistant.',
    status: 'active',
    model: 'gpt-4.1-mini',
  });
  expect(agentResponse.status).toBe(201);
  const agentId = agentResponse.body.data.id as string;

  const runResponse = await owner.agent.post(`/v1/agents/${agentId}/runs`).send({
    message: 'Hello observability',
  });
  expect(runResponse.status).toBe(201);
  return runResponse.body.data.run.id as string;
}

describe('Assessment 09: traces & observability API', () => {
  it('lists trace events and provider calls for an agent run', async () => {
    const owner = await registerOwner(app);
    const agentRunId = await createAgentAndRun(owner);

    const traces = await owner.agent.get(
      `/v1/observability/agent-runs/${agentRunId}/trace-events`,
    );
    expect(traces.status).toBe(200);
    expect(traces.body.data).toBeInstanceOf(Array);
    expect(traces.body.data.length).toBeGreaterThan(0);

    const calls = await owner.agent.get(
      `/v1/observability/agent-runs/${agentRunId}/provider-calls`,
    );
    expect(calls.status).toBe(200);
    expect(calls.body.data).toBeInstanceOf(Array);
    expect(calls.body.data.length).toBeGreaterThan(0);
  });

  it('lists trace events with pagination and filters', async () => {
    const owner = await registerOwner(app);
    const agentRunId = await createAgentAndRun(owner);

    const listed = await owner.agent.get('/v1/observability/trace-events');
    expect(listed.status).toBe(200);
    expect(listed.body.data).toBeInstanceOf(Array);
    const total = (listed.body as { meta?: { pagination?: { total: number } } }).meta?.pagination?.total;
    expect(total).toBeGreaterThanOrEqual(0);

    const filtered = await owner.agent.get(
      `/v1/observability/trace-events?agentRunId=${agentRunId}`,
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toBeInstanceOf(Array);
  });

  it('lists provider calls with status filter', async () => {
    const owner = await registerOwner(app);
    await createAgentAndRun(owner);

    const succeeded = await owner.agent.get('/v1/observability/provider-calls?status=succeeded');
    expect(succeeded.status).toBe(200);
    expect(succeeded.body.data).toBeInstanceOf(Array);
  });

  it('returns observability summary', async () => {
    const owner = await registerOwner(app);
    await createAgentAndRun(owner);

    const summary = await owner.agent.get('/v1/observability/summary?period=day');
    expect(summary.status).toBe(200);
    expect(summary.body.data.period).toBe('day');
    expect(summary.body.data.totalAgentRuns).toBeGreaterThanOrEqual(0);
    expect(summary.body.data.totalProviderCalls).toBeGreaterThanOrEqual(0);
    expect(summary.body.data.byProvider).toBeInstanceOf(Array);
  });

  it('isolates observability data by organization', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);
    await createAgentAndRun(ownerA);

    const tracesB = await ownerB.agent.get('/v1/observability/trace-events');
    expect(tracesB.status).toBe(200);
    expect(tracesB.body.data).toHaveLength(0);
  });
});
