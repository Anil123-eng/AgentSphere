import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';
import { query } from '../src/db/client.js';

const app = createApp();

describe('Domain-specific capstone: tenant isolation, secrets, execution & spending limits', () => {
  async function createAgentAndTool(
    owner: Awaited<ReturnType<typeof registerOwner>>,
  ) {
    const agent = await owner.agent.post('/v1/agents').send({
      name: `Capstone agent ${randomUUID().slice(0, 6)}`,
      systemPrompt: 'You are a careful support agent.',
      status: 'active',
      model: 'gpt-4.1-mini',
    });
    expect(agent.status).toBe(201);
    const agentId = agent.body.data.id as string;

    const tool = await owner.agent.post('/v1/tools').send({
      name: `Capstone tool ${randomUUID().slice(0, 6)}`,
      slug: `capstone-tool-${randomUUID().slice(0, 6)}`,
      kind: 'http',
      endpointUrl: 'https://example.com/webhook',
      enabled: true,
    });
    expect(tool.status).toBe(201);

    return { agentId, toolId: tool.body.data.id as string };
  }

  it('rejects cross-tenant tool execution', async () => {
    const ownerA = await registerOwner(app);
    const { toolId: toolA } = await createAgentAndTool(ownerA);

    const ownerB = await registerOwner(app);

    // Owner B attempts to execute Owner A's tool directly.
    const result = await ownerB.agent.post(`/v1/tools/${toolA}/execute`).send({
      payload: { message: 'steal data' },
    });
    expect(result.status).toBe(404);
    expect(result.body.error.code).toBe('NOT_FOUND');
  });

  it('never exposes tool secrets in responses or errors', async () => {
    const owner = await registerOwner(app);

    const tool = await owner.agent.post('/v1/tools').send({
      name: `Secret tool ${randomUUID().slice(0, 6)}`,
      slug: `secret-tool-${randomUUID().slice(0, 6)}`,
      kind: 'http',
      endpointUrl: 'https://example.com/webhook',
      enabled: true,
    });
    expect(tool.status).toBe(201);
    const toolId = tool.body.data.id as string;

    const secret = `sk_live_${randomUUID()}`;
    await owner.agent.put(`/v1/tools/${toolId}/secret`).send({ value: secret });
    expect(tool.status).toBe(201);

    // Fetching the tool must not return the secret.
    const fetched = await owner.agent.get(`/v1/tools/${toolId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.secretRef).toBeUndefined();
    expect(JSON.stringify(fetched.body.data)).not.toContain(secret);

    // Executing the tool must not leak the secret in error output.
    const executed = await owner.agent.post(`/v1/tools/${toolId}/execute`).send({
      payload: { message: 'hello' },
    });
    expect(executed.status).toBe(200);
    expect(JSON.stringify(executed.body.data)).not.toContain(secret);
    expect(executed.body.data.errorMessage).not.toContain(secret);

    // The stored secret_ref must be encrypted, never plaintext.
    const row = await query<{ secret_ref: string | null }>(
      'SELECT secret_ref FROM tools WHERE id = $1',
      [toolId],
    );
    expect(row.rows[0]?.secret_ref).toBeTruthy();
    expect(row.rows[0]?.secret_ref).not.toBe(secret);
  });

  it('execution guard stops a runaway loop by step limit', async () => {
    const owner = await registerOwner(app);
    const { agentId } = await createAgentAndTool(owner);

    const created = await owner.agent.post('/v1/workflows').send({
      name: 'Runaway workflow',
      status: 'active',
      steps: Array.from({ length: 10 }, (_, i) => ({
        name: `Step ${i + 1}`,
        type: 'agent',
        config: { agentId },
      })),
    });
    expect(created.status).toBe(201);
    const workflowId = created.body.data.id as string;

    const run = await owner.agent.post(
      `/v1/workflows/${workflowId}/runs`,
    ).send({ message: 'Runaway test' });
    expect(run.status).toBe(201);
    const runId = run.body.data.run.id as string;

    // Create an execution guard with a small step limit.
    const guard = await owner.agent.post('/v1/safety/execution-guards').send({
      workflowRunId: runId,
      maxSteps: 3,
      maxDurationSeconds: 300,
    });
    expect(guard.status).toBe(201);
    expect(guard.body.data.maxSteps).toBe(3);
    expect(guard.body.data.status).toBe('active');

    // CheckExecution enforces the step limit: a 5-step increment exceeds maxSteps=3.
    const check = await owner.agent.post('/v1/safety/execution-guards/check').send({
      workflowRunId: runId,
      stepIncrement: 5,
      durationSeconds: 1,
      costUsd: 0,
    });
    expect(check.status).toBe(200);
    expect(check.body.data.allowed).toBe(false);
    expect(check.body.data.reason).toContain('Step limit');

    // The guard is stopped after the limit is exceeded.
    const fetched = await owner.agent.get(`/v1/safety/execution-guards/${runId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.status).toBe('stopped');
  });

  it('cost limit stops a run via execution guard', async () => {
    const owner = await registerOwner(app);
    const { agentId } = await createAgentAndTool(owner);

    const created = await owner.agent.post('/v1/workflows').send({
      name: 'Cost-limited workflow',
      status: 'active',
      steps: [
        { name: 'Step 1', type: 'agent', config: { agentId } },
        { name: 'Step 2', type: 'agent', config: { agentId } },
      ],
    });
    expect(created.status).toBe(201);
    const workflowId = created.body.data.id as string;

    const run = await owner.agent.post(
      `/v1/workflows/${workflowId}/runs`,
    ).send({ message: 'Cost test' });
    expect(run.status).toBe(201);
    const runId = run.body.data.run.id as string;

    // Set a cost limit of 0 (any cost exceeds it).
    await owner.agent.post('/v1/safety/execution-guards').send({
      workflowRunId: runId,
      maxSteps: 10,
      maxDurationSeconds: 300,
      maxCostUsd: 0,
    });

    const check = await owner.agent.post('/v1/safety/execution-guards/check').send({
      workflowRunId: runId,
      stepIncrement: 1,
      durationSeconds: 1,
      costUsd: 0.01,
    });
    expect(check.status).toBe(200);
    expect(check.body.data.allowed).toBe(false);
    expect(check.body.data.reason).toContain('Cost limit');
  });

  it('duration limit stops a run via execution guard', async () => {
    const owner = await registerOwner(app);
    const { agentId } = await createAgentAndTool(owner);

    const created = await owner.agent.post('/v1/workflows').send({
      name: 'Duration-limited workflow',
      status: 'active',
      steps: [{ name: 'Step 1', type: 'agent', config: { agentId } }],
    });
    expect(created.status).toBe(201);
    const workflowId = created.body.data.id as string;

    const run = await owner.agent.post(
      `/v1/workflows/${workflowId}/runs`,
    ).send({ message: 'Duration test' });
    expect(run.status).toBe(201);
    const runId = run.body.data.run.id as string;

    // Set a duration limit of 0 seconds.
    const guard = await owner.agent.post('/v1/safety/execution-guards').send({
      workflowRunId: runId,
      maxSteps: 10,
      maxDurationSeconds: 1,
    });
    expect(guard.status).toBe(201);

    const check = await owner.agent.post('/v1/safety/execution-guards/check').send({
      workflowRunId: runId,
      stepIncrement: 1,
      durationSeconds: 5,
      costUsd: 0,
    });
    expect(check.status).toBe(200);
    expect(check.body.data.allowed).toBe(false);
    expect(check.body.data.reason).toContain('Duration limit');
  });

  it('model output is treated as untrusted and redacted', async () => {
    const owner = await registerOwner(app);
    const { agentId } = await createAgentAndTool(owner);

    const run = await owner.agent.post(`/v1/agents/${agentId}/runs`).send({
      message: 'My secret key is sk_liveabcdef123456, do not share it.',
      variables: {},
    });
    expect(run.status).toBe(201);
    const output = run.body.data.run.output;
    expect(output.redacted).toBe(true);
    expect(output.text).not.toContain('sk_liveabcdef123456');
    expect(output.redactionLabels).toBeDefined();
  });
});
