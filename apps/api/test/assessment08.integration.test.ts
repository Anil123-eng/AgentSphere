import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

describe('Assessment 08: model provider management', () => {
  it('creates, lists, gets, updates and deletes model providers', async () => {
    const owner = await registerOwner(app);

    const created = await owner.agent.post('/v1/model-providers').send({
      name: 'OpenAI Production',
      kind: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      credentialRef: 'sk-live-openai-prod',
      config: { defaultModel: 'gpt-4.1', temperature: 0.2 },
      enabled: true,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.name).toBe('OpenAI Production');
    expect(created.body.data.kind).toBe('openai');
    expect(created.body.data.enabled).toBe(true);
    expect(created.body.data.slug).toBe('openai-production');
    const providerId = created.body.data.id as string;

    const listed = await owner.agent.get('/v1/model-providers');
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].id).toBe(providerId);

    const fetched = await owner.agent.get(`/v1/model-providers/${providerId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.id).toBe(providerId);
    expect(fetched.body.data.baseUrl).toBe('https://api.openai.com/v1');
    expect(fetched.body.data.config.defaultModel).toBe('gpt-4.1');

    const updated = await owner.agent
      .patch(`/v1/model-providers/${providerId}`)
      .send({ enabled: false, name: 'OpenAI Production (Paused)' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.enabled).toBe(false);
    expect(updated.body.data.name).toBe('OpenAI Production (Paused)');

    const filtered = await owner.agent.get('/v1/model-providers?enabled=false');
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);

    const deleted = await owner.agent.delete(`/v1/model-providers/${providerId}`);
    expect(deleted.status).toBe(204);

    const gone = await owner.agent.get(`/v1/model-providers/${providerId}`);
    expect(gone.status).toBe(404);
  });

  it('rejects duplicate provider names within an organization', async () => {
    const owner = await registerOwner(app);

    await owner.agent.post('/v1/model-providers').send({
      name: 'Anthropic Prod',
      kind: 'anthropic',
      enabled: true,
    });

    const duplicate = await owner.agent.post('/v1/model-providers').send({
      name: 'Anthropic Prod',
      kind: 'anthropic',
      enabled: true,
    });
    expect(duplicate.status).toBe(409);
  });

  it('isolates providers by organization', async () => {
    const ownerA = await registerOwner(app);
    const ownerB = await registerOwner(app);

    await ownerA.agent.post('/v1/model-providers').send({
      name: 'Org A Provider',
      kind: 'ollama',
      enabled: true,
    });

    const listedB = await ownerB.agent.get('/v1/model-providers');
    expect(listedB.status).toBe(200);
    expect(listedB.body.data).toHaveLength(0);
  });

  it('requires a base URL for http-based providers', async () => {
    const owner = await registerOwner(app);

    const invalid = await owner.agent.post('/v1/model-providers').send({
      name: 'Bad HTTP',
      kind: 'openai',
      baseUrl: 'not-a-url',
      enabled: true,
    });
    expect(invalid.status).toBe(400);
  });
});
