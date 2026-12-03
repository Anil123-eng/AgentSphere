import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

describe('Assessment 15: AI incident simulation and safety controls', () => {
  it('records a circuit breaker failure event and opens the breaker', async () => {
    const owner = await registerOwner(app);
    const providerId = randomUUID();

    const event = await owner.agent
      .post(`/v1/safety/circuit-breakers/${providerId}/events`)
      .send({ success: false });
    expect(event.status).toBe(200);
    expect(event.body.data.providerId).toBe(providerId);
    expect(event.body.data.state).toBe('open');
    expect(event.body.data.failureCount).toBe(1);

    const fetched = await owner.agent.get(`/v1/safety/circuit-breakers/${providerId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.state).toBe('open');
  });

  it('records a circuit breaker success event and closes the breaker', async () => {
    const owner = await registerOwner(app);
    const providerId = randomUUID();

    await owner.agent
      .post(`/v1/safety/circuit-breakers/${providerId}/events`)
      .send({ success: false });
    const event = await owner.agent
      .post(`/v1/safety/circuit-breakers/${providerId}/events`)
      .send({ success: true });
    expect(event.status).toBe(200);
    expect(event.body.data.state).toBe('closed');
    expect(event.body.data.successCount).toBe(1);
  });

  it('lists all circuit breakers', async () => {
    const owner = await registerOwner(app);
    const providerId = randomUUID();

    await owner.agent
      .post(`/v1/safety/circuit-breakers/${providerId}/events`)
      .send({ success: false });

    const list = await owner.agent.get('/v1/safety/circuit-breakers');
    expect(list.status).toBe(200);
    expect(list.body.data.length).toBeGreaterThanOrEqual(1);
    expect(list.body.data.some((b: { providerId: string }) => b.providerId === providerId)).toBe(
      true,
    );
  });

  it('creates an execution guard for a workflow run', async () => {
    const owner = await registerOwner(app);
    const runId = randomUUID();

    const created = await owner.agent.post('/v1/safety/execution-guards').send({
      workflowRunId: runId,
      maxSteps: 5,
      maxDurationSeconds: 300,
      maxCostUsd: 1.0,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.workflowRunId).toBe(runId);
    expect(created.body.data.maxSteps).toBe(5);
    expect(created.body.data.status).toBe('active');
  });

  it('rejects duplicate execution guard for the same run', async () => {
    const owner = await registerOwner(app);
    const runId = randomUUID();

    await owner.agent.post('/v1/safety/execution-guards').send({
      workflowRunId: runId,
      maxSteps: 5,
    });

    const duplicate = await owner.agent.post('/v1/safety/execution-guards').send({
      workflowRunId: runId,
      maxSteps: 5,
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('EXECUTION_GUARD_EXISTS');
  });

  it('checks execution allowed within limits', async () => {
    const owner = await registerOwner(app);
    const runId = randomUUID();

    await owner.agent.post('/v1/safety/execution-guards').send({
      workflowRunId: runId,
      maxSteps: 10,
      maxDurationSeconds: 300,
    });

    const check = await owner.agent.post('/v1/safety/execution-guards/check').send({
      workflowRunId: runId,
      stepIncrement: 1,
      durationSeconds: 10,
      costUsd: 0.1,
    });
    expect(check.status).toBe(200);
    expect(check.body.data.allowed).toBe(true);
  });

  it('stops execution when step limit is exceeded (runaway loop protection)', async () => {
    const owner = await registerOwner(app);
    const runId = randomUUID();

    await owner.agent.post('/v1/safety/execution-guards').send({
      workflowRunId: runId,
      maxSteps: 2,
      maxDurationSeconds: 300,
    });

    // Consume the step budget.
    await owner.agent.post('/v1/safety/execution-guards/check').send({
      workflowRunId: runId,
      stepIncrement: 1,
      durationSeconds: 1,
      costUsd: 0,
    });
    await owner.agent.post('/v1/safety/execution-guards/check').send({
      workflowRunId: runId,
      stepIncrement: 1,
      durationSeconds: 1,
      costUsd: 0,
    });

    // This third step would exceed the limit.
    const over = await owner.agent.post('/v1/safety/execution-guards/check').send({
      workflowRunId: runId,
      stepIncrement: 1,
      durationSeconds: 1,
      costUsd: 0,
    });
    expect(over.status).toBe(200);
    expect(over.body.data.allowed).toBe(false);
    expect(over.body.data.reason).toContain('Step limit');
  });

  it('records an incident', async () => {
    const owner = await registerOwner(app);

    const created = await owner.agent.post('/v1/safety/incidents').send({
      organizationId: owner.session.organization.id,
      type: 'cost_spike',
      severity: 'high',
      description: 'Token cost spiked 300% above baseline for provider openai.',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.type).toBe('cost_spike');
    expect(created.body.data.severity).toBe('high');
    expect(created.body.data.resolvedAt).toBeNull();
  });

  it('lists incidents isolated by organization', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);

    const created = await ownerA.agent.post('/v1/safety/incidents').send({
      organizationId: ownerA.session.organization.id,
      type: 'provider_outage',
      severity: 'critical',
      description: 'Primary LLM provider returned 503 for 5 minutes.',
    });
    console.log('INCIDENT CREATE A:', created.status, JSON.stringify(created.body));
    expect(created.status).toBe(201);

    const incidentsA = await ownerA.agent.get('/v1/safety/incidents');
    expect(incidentsA.status).toBe(200);
    expect(incidentsA.body.data).toHaveLength(1);

    const incidentsB = await ownerB.agent.get('/v1/safety/incidents');
    expect(incidentsB.status).toBe(200);
    expect(incidentsB.body.data).toHaveLength(0);
  });

  it('resolves an incident', async () => {
    const owner = await registerOwner(app);

    const created = await owner.agent.post('/v1/safety/incidents').send({
      organizationId: owner.session.organization.id,
      type: 'incorrect_tool_execution',
      severity: 'medium',
      description: 'Agent called a tool with an invalid parameter schema.',
    });
    const incidentId = created.body.data.id;

    const resolved = await owner.agent.patch(`/v1/safety/incidents/${incidentId}/resolve`).send({
      resolution: 'Updated tool schema validation to reject unknown parameters.',
    });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.resolvedAt).not.toBeNull();
    expect(resolved.body.data.resolution).toContain('schema validation');
  });

  it('rejects invalid incident input', async () => {
    const owner = await registerOwner(app);

    const result = await owner.agent.post('/v1/safety/incidents').send({
      organizationId: owner.session.organization.id,
      type: 'cost_spike',
      severity: 'medium',
      description: '',
    });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects incident for non-existent organization via cross-tenant access', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);

    // Owner B tries to resolve an incident belonging to Owner A.
    const created = await ownerA.agent.post('/v1/safety/incidents').send({
      organizationId: ownerA.session.organization.id,
      type: 'cross_tenant_access',
      severity: 'critical',
      description: 'Agent retrieved knowledge belonging to another tenant.',
    });
    const incidentId = created.body.data.id;

    const resolved = await ownerB.agent.patch(`/v1/safety/incidents/${incidentId}/resolve`).send({
      resolution: 'Should not succeed.',
    });
    expect(resolved.status).toBe(404);
  });
});
