import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

describe('Assessment 14: quota and operational cost controls', () => {
  it('sets and gets a quota config for an organization', async () => {
    const owner = await registerOwner(app);

    const created = await owner.agent.post('/v1/quota/config').send({
      period: 'day',
      maxRunsPerDay: 10,
      maxTokensPerDay: 1000,
      maxCostUsdPerDay: 5.0,
      maxConcurrentRuns: 3,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.maxRunsPerDay).toBe(10);
    expect(created.body.data.maxTokensPerDay).toBe(1000);
    expect(created.body.data.maxCostUsdPerDay).toBe(5);
    expect(created.body.data.maxConcurrentRuns).toBe(3);

    const fetched = await owner.agent.get('/v1/quota/config');
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.maxRunsPerDay).toBe(10);
  });

  it('updates a quota config', async () => {
    const owner = await registerOwner(app);

    await owner.agent.post('/v1/quota/config').send({
      period: 'day',
      maxRunsPerDay: 5,
    });

    const updated = await owner.agent.patch('/v1/quota/config').send({
      maxRunsPerDay: 20,
      maxCostUsdPerDay: 10.0,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.maxRunsPerDay).toBe(20);
    expect(updated.body.data.maxCostUsdPerDay).toBe(10);
  });

  it('checks quota allowed when no config exists', async () => {
    const owner = await registerOwner(app);

    const result = await owner.agent.post('/v1/quota/check').send({
      organizationId: owner.session.organization.id,
      estimatedTokens: 100,
      estimatedCostUsd: 1.0,
    });
    expect(result.status).toBe(200);
    expect(result.body.data.allowed).toBe(true);
  });

  it('rejects quota when run limit reached', async () => {
    const owner = await registerOwner(app);

    await owner.agent.post('/v1/quota/config').send({
      period: 'day',
      maxRunsPerDay: 1,
    });

    // Record one usage to consume the limit.
    await owner.agent.post('/v1/quota/usage').send({
      organizationId: owner.session.organization.id,
      runs: 1,
      tokens: 0,
      costUsd: 0,
    });

    const result = await owner.agent.post('/v1/quota/check').send({
      organizationId: owner.session.organization.id,
      estimatedTokens: 0,
      estimatedCostUsd: 0,
    });
    expect(result.status).toBe(200);
    expect(result.body.data.allowed).toBe(false);
    expect(result.body.data.reason).toContain('run limit');
  });

  it('records usage and reports remaining', async () => {
    const owner = await registerOwner(app);

    await owner.agent.post('/v1/quota/config').send({
      period: 'day',
      maxRunsPerDay: 10,
      maxTokensPerDay: 1000,
      maxCostUsdPerDay: 100.0,
    });

    const recorded = await owner.agent.post('/v1/quota/usage').send({
      organizationId: owner.session.organization.id,
      runs: 3,
      tokens: 250,
      costUsd: 12.5,
    });
    expect(recorded.status).toBe(201);

    const check = await owner.agent.post('/v1/quota/check').send({
      organizationId: owner.session.organization.id,
      estimatedTokens: 0,
      estimatedCostUsd: 0,
    });
    expect(check.status).toBe(200);
    expect(check.body.data.allowed).toBe(true);
    expect(check.body.data.remaining.runs).toBe(6);
    expect(check.body.data.remaining.tokens).toBe(750);
    expect(check.body.data.remaining.costUsd).toBe(87.5);
  });

  it('rejects invalid quota config input', async () => {
    const owner = await registerOwner(app);

    const result = await owner.agent.post('/v1/quota/config').send({
      period: 'day',
      maxRunsPerDay: -1,
    });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('keeps quotas isolated by organization', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);

    await ownerA.agent.post('/v1/quota/config').send({
      period: 'day',
      maxRunsPerDay: 1,
    });

    // Org B has no config; its check should be allowed.
    const checkB = await ownerB.agent.post('/v1/quota/check').send({
      organizationId: ownerB.session.organization.id,
      estimatedTokens: 0,
      estimatedCostUsd: 0,
    });
    expect(checkB.status).toBe(200);
    expect(checkB.body.data.allowed).toBe(true);

    // Org B cannot see Org A's usage.
    const usageB = await ownerB.agent.get('/v1/quota/usage');
    expect(usageB.status).toBe(200);
    expect(usageB.body.data).toHaveLength(0);
  });
});
