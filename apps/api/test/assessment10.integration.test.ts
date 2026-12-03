import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { registerOwner } from './helpers.js';

const app = createApp();

async function createHttpTool(
  owner: Awaited<ReturnType<typeof registerOwner>>,
): Promise<string> {
  const response = await owner.agent.post('/v1/tools').send({
    name: `Test Tool ${randomUUID().slice(0, 6)}`,
    slug: `test-tool-${randomUUID().slice(0, 6)}`,
    kind: 'http',
    endpointUrl: 'https://example.com/webhook',
    enabled: true,
  });
  expect(response.status).toBe(201);
  return response.body.data.id as string;
}

describe('Assessment 10: tool execution engine', () => {
  it('executes an HTTP tool and returns the result', async () => {
    const owner = await registerOwner(app);
    const toolId = await createHttpTool(owner);

    const result = await owner.agent.post(`/v1/tools/${toolId}/execute`).send({
      payload: { message: 'hello' },
      timeoutSeconds: 10,
    });
    expect(result.status).toBe(200);
    expect(result.body.data.toolId).toBe(toolId);
    expect(result.body.data.status).toBe('failed');
    expect(result.body.data.errorMessage).toContain('HTTP');
    expect(result.body.data.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('rejects execution of a disabled tool', async () => {
    const owner = await registerOwner(app);
    const toolId = await createHttpTool(owner);

    await owner.agent.patch(`/v1/tools/${toolId}`).send({ enabled: false });

    const result = await owner.agent.post(`/v1/tools/${toolId}/execute`).send({
      payload: { message: 'hello' },
    });
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe('TOOL_DISABLED');
  });

  it('rejects execution of a non-HTTP tool', async () => {
    const owner = await registerOwner(app);
    const response = await owner.agent.post('/v1/tools').send({
      name: `Builtin Tool ${randomUUID().slice(0, 6)}`,
      slug: `builtin-tool-${randomUUID().slice(0, 6)}`,
      kind: 'builtin',
      enabled: true,
    });
    expect(response.status).toBe(201);
    const toolId = response.body.data.id as string;

    const result = await owner.agent.post(`/v1/tools/${toolId}/execute`).send({
      payload: { message: 'hello' },
    });
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe('TOOL_NOT_HTTP');
  });

  it('requires tool existence', async () => {
    const owner = await registerOwner(app);
    const result = await owner.agent
      .post(`/v1/tools/${randomUUID()}/execute`)
      .send({ payload: {} });
    expect(result.status).toBe(404);
  });
});
