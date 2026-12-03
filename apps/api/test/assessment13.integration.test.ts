import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

describe('Assessment 13: evaluation framework', () => {
  it('creates datasets, adds cases, runs eval and gets results', async () => {
    const owner = await registerOwner(app);

    // Create an agent for the eval
    const agentResponse = await owner.agent.post('/v1/agents').send({
      name: `Eval agent ${randomUUID().slice(0, 6)}`,
      systemPrompt: 'You are a test agent.',
      status: 'active',
      model: 'gpt-4.1-mini',
    });
    expect(agentResponse.status).toBe(201);
    const agentId = agentResponse.body.data.id as string;

    // Create dataset
    const dataset = await owner.agent.post('/v1/evaluation/datasets').send({
      name: `Test dataset ${randomUUID().slice(0, 6)}`,
      description: 'A test evaluation dataset',
    });
    expect(dataset.status).toBe(201);
    expect(dataset.body.data.name).toContain('Test dataset');
    const datasetId = dataset.body.data.id as string;

    // Add cases
    const case1 = await owner.agent.post(`/v1/evaluation/datasets/${datasetId}/cases`).send({
      input: 'What is the capital of France?',
      expectedOutput: 'Paris',
    });
    expect(case1.status).toBe(201);

    const case2 = await owner.agent.post(`/v1/evaluation/datasets/${datasetId}/cases`).send({
      input: 'What is 2+2?',
      expectedOutput: '4',
    });
    expect(case2.status).toBe(201);

    // List cases
    const cases = await owner.agent.get(`/v1/evaluation/datasets/${datasetId}/cases`);
    expect(cases.status).toBe(200);
    expect(cases.body.data).toHaveLength(2);

    // Start eval run
    const run = await owner.agent.post('/v1/evaluation/runs').send({
      datasetId,
      agentId,
    });
    expect(run.status).toBe(201);
    expect(run.body.data.status).toBe('completed');
    expect(run.body.data.totalCases).toBe(2);
    expect(run.body.data.passedCases).toBeGreaterThanOrEqual(0);
    const runId = run.body.data.id as string;

    // Get results
    const results = await owner.agent.get(`/v1/evaluation/runs/${runId}/results`);
    expect(results.status).toBe(200);
    expect(results.body.data).toHaveLength(2);

    // List runs
    const runs = await owner.agent.get('/v1/evaluation/runs');
    expect(runs.status).toBe(200);
    expect(runs.body.data).toHaveLength(1);

    // Get run
    const fetched = await owner.agent.get(`/v1/evaluation/runs/${runId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.id).toBe(runId);
  });

  it('rejects eval run for non-existent dataset', async () => {
    const owner = await registerOwner(app);
    const agentResponse = await owner.agent.post('/v1/agents').send({
      name: `Agent ${randomUUID().slice(0, 6)}`,
      systemPrompt: 'Test.',
      status: 'active',
      model: 'gpt-4.1-mini',
    });
    expect(agentResponse.status).toBe(201);
    const agentId = agentResponse.body.data.id as string;

    const run = await owner.agent.post('/v1/evaluation/runs').send({
      datasetId: '00000000-0000-0000-0000-000000000000',
      agentId,
    });
    expect(run.status).toBe(404);
  });

  it('isolates datasets by organization', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);

    await ownerA.agent.post('/v1/evaluation/datasets').send({
      name: `Dataset A ${randomUUID().slice(0, 6)}`,
    });

    const datasetsB = await ownerB.agent.get('/v1/evaluation/datasets');
    expect(datasetsB.status).toBe(200);
    expect(datasetsB.body.data).toHaveLength(0);
  });
});
