import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { query } from '../src/db/client.js';
import { registerOwner } from './helpers.js';

const app = createApp();

async function createAgent(owner: Awaited<ReturnType<typeof registerOwner>>): Promise<string> {
  const response = await owner.agent.post('/v1/agents').send({
    name: `Assessment agent ${randomUUID().slice(0, 6)}`,
    systemPrompt: 'You are a grounded assistant for {{company}}.',
    status: 'active',
    model: 'gpt-4.1-mini',
  });
  expect(response.status).toBe(201);
  return response.body.data.id as string;
}

describe('Assessment 01: builder, knowledge, tools, workflows, traces and usage', () => {
  it('configures tools, validates HTTP endpoints and keeps tenants isolated', async () => {
    const tenantA = await registerOwner(app);
    const tenantB = await registerOwner(app);

    const missingEndpoint = await tenantA.agent.post('/v1/tools').send({
      name: 'Broken tool',
      kind: 'http',
    });
    expect(missingEndpoint.status).toBe(400);
    expect(missingEndpoint.body.error.code).toBe('VALIDATION_ERROR');

    const unsafeScheme = await tenantA.agent.post('/v1/tools').send({
      name: 'File tool',
      kind: 'http',
      endpointUrl: 'file:///etc/passwd',
    });
    expect(unsafeScheme.status).toBe(400);

    const created = await tenantA.agent.post('/v1/tools').send({
      name: 'CRM lookup',
      kind: 'http',
      endpointUrl: 'https://crm.example.test/lookup',
      description: 'Reads customer records',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.slug).toBe('crm-lookup');

    const updated = await tenantA.agent.patch(`/v1/tools/${created.body.data.id}`).send({
      enabled: false,
      description: 'Disabled for review',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.enabled).toBe(false);

    const crossTenant = await tenantB.agent.get(`/v1/tools/${created.body.data.id}`);
    expect(crossTenant.status).toBe(404);

    const auditorSuffix = randomUUID().slice(0, 8);
    const auditor = await request(app)
      .post('/v1/auth/register')
      .send({
        email: `auditor-tools-${auditorSuffix}@example.test`,
        password: 'CorrectHorse9!',
        displayName: 'Tools Auditor',
        organizationName: 'Auditor Tools',
        organizationSlug: `auditor-tools-${auditorSuffix}`,
      });
    await query(
      `INSERT INTO memberships (organization_id, user_id, role) VALUES ($1, $2, 'auditor')`,
      [tenantA.session.organization.id, auditor.body.data.user.id],
    );
    const auditorHttp = request.agent(app);
    await auditorHttp.post('/v1/auth/login').send({
      email: `auditor-tools-${auditorSuffix}@example.test`,
      password: 'CorrectHorse9!',
      organizationSlug: tenantA.session.organization.slug,
    });
    const denied = await auditorHttp.post('/v1/tools').send({
      name: 'Auditor tool',
      kind: 'builtin',
    });
    expect(denied.status).toBe(403);
  });

  it('uploads knowledge, chunks it and rejects duplicate content', async () => {
    const owner = await registerOwner(app);
    const content =
      'AgentSphere is a multi-tenant agent platform.\n\n' +
      'Knowledge documents are chunked deterministically by the FastAPI service. '.repeat(30);

    const upload = await owner.agent.post('/v1/knowledge/documents').send({
      title: 'Platform overview',
      sourceName: 'Product docs',
      content,
    });
    expect(upload.status).toBe(201);
    expect(upload.body.data.status).toBe('ready');
    expect(upload.body.data.chunkCount).toBeGreaterThan(0);
    expect(upload.body.data.chunks.length).toBe(upload.body.data.chunkCount);
    expect(upload.body.data.chunks[0].tokenCount).toBeGreaterThan(0);

    const duplicate = await owner.agent.post('/v1/knowledge/documents').send({
      title: 'Duplicate upload',
      sourceName: 'Product docs',
      content,
    });
    expect(duplicate.status).toBe(409);

    const tooShort = await owner.agent.post('/v1/knowledge/documents').send({
      title: 'Short',
      content: 'too short',
    });
    expect(tooShort.status).toBe(400);

    const list = await owner.agent.get('/v1/knowledge/documents');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);

    const detail = await owner.agent.get(`/v1/knowledge/documents/${upload.body.data.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.chunks).toHaveLength(upload.body.data.chunkCount);

    const otherTenant = await registerOwner(app);
    const hidden = await otherTenant.agent.get(`/v1/knowledge/documents/${upload.body.data.id}`);
    expect(hidden.status).toBe(404);
  });

  it('runs an agent, records traces and usage, and enforces usage limits', async () => {
    const owner = await registerOwner(app);
    const agentId = await createAgent(owner);

    const run = await owner.agent.post(`/v1/agents/${agentId}/runs`).send({
      message: 'Summarize the return policy.',
      variables: { company: 'Acme' },
    });
    expect(run.status).toBe(201);
    expect(run.body.data.run.status).toBe('succeeded');
    expect(run.body.data.run.output.simulated).toBe(true);
    expect(run.body.data.traces).toHaveLength(4);
    expect(run.body.data.traces.map((event: { eventType: string }) => event.eventType)).toEqual([
      'prompt.resolve',
      'knowledge.search',
      'provider.call',
      'run.completed',
    ]);
    expect(run.body.data.providerCalls).toHaveLength(1);

    const list = await owner.agent.get('/v1/runs?page=1&pageSize=10');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);

    const usage = await owner.agent.get('/v1/usage/summary');
    expect(usage.status).toBe(200);
    expect(usage.body.data.totals.agentRuns).toBe(1);
    expect(usage.body.data.totals.inputTokens).toBeGreaterThan(0);
    expect(usage.body.data.daily).toHaveLength(14);

    await query(
      `INSERT INTO usage_limits (organization_id, metric, period, limit_value)
       VALUES ($1, 'agent_runs', 'daily', 0)`,
      [owner.session.organization.id],
    );
    const blocked = await owner.agent.post(`/v1/agents/${agentId}/runs`).send({
      message: 'This should be blocked.',
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('USAGE_LIMIT_EXCEEDED');

    await query('DELETE FROM usage_limits WHERE organization_id = $1', [
      owner.session.organization.id,
    ]);
    const archivedAgent = await owner.agent.patch(`/v1/agents/${agentId}`).send({
      status: 'archived',
      version: 1,
    });
    expect(archivedAgent.status).toBe(200);
    const archivedRun = await owner.agent.post(`/v1/agents/${agentId}/runs`).send({
      message: 'Cannot run archived agents.',
    });
    expect(archivedRun.status).toBe(409);
    expect(archivedRun.body.error.code).toBe('AGENT_ARCHIVED');
  });

  it('builds and executes a workflow with an approval gate and agent provenance', async () => {
    const owner = await registerOwner(app);
    const agentId = await createAgent(owner);

    const tool = await owner.agent.post('/v1/tools').send({
      name: 'Ticket lookup',
      kind: 'builtin',
    });
    expect(tool.status).toBe(201);

    const invalid = await owner.agent.post('/v1/workflows').send({
      name: 'Missing agent target',
      status: 'active',
      steps: [{ name: 'Broken step', type: 'agent', config: {} }],
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const created = await owner.agent.post('/v1/workflows').send({
      name: 'Support escalation',
      description: 'Answer, enrich and request review',
      status: 'active',
      steps: [
        {
          name: 'Draft answer',
          type: 'agent',
          config: { agentId, message: 'Draft a grounded answer' },
        },
        {
          name: 'Look up ticket',
          type: 'tool',
          config: { toolId: tool.body.data.id, message: 'Enrich with ticket data' },
        },
        {
          name: 'Manager review',
          type: 'approval',
          config: { title: 'Approve escalation', description: 'Review the drafted answer.' },
        },
      ],
    });
    expect(created.status).toBe(201);
    expect(created.body.data.steps).toHaveLength(3);
    expect(created.body.data.version).toBe(1);

    const run = await owner.agent.post(`/v1/workflows/${created.body.data.id}/runs`).send({
      message: 'Customer wants a refund.',
    });
    expect(run.status).toBe(201);
    expect(run.body.data.run.status).toBe('waiting_approval');
    expect(run.body.data.steps).toHaveLength(3);
    expect(run.body.data.steps[0].status).toBe('succeeded');
    expect(run.body.data.steps[1].status).toBe('succeeded');
    expect(run.body.data.steps[2].status).toBe('waiting_approval');
    expect(run.body.data.agentRunIds).toHaveLength(1);

    const agentRun = await owner.agent.get(`/v1/runs/${run.body.data.agentRunIds[0]}`);
    expect(agentRun.status).toBe(200);
    expect(agentRun.body.data.run.source).toBe('workflow');
    expect(agentRun.body.data.run.workflowRunId).toBe(run.body.data.run.id);

    const approval = await query<{ status: string }>(
      'SELECT status FROM approvals WHERE organization_id = $1 AND workflow_run_id = $2',
      [owner.session.organization.id, run.body.data.run.id],
    );
    expect(approval.rows[0]?.status).toBe('pending');

    const staleUpdate = await owner.agent.patch(`/v1/workflows/${created.body.data.id}`).send({
      name: 'Renamed after run',
      version: 1,
    });
    expect(staleUpdate.status).toBe(200);
    expect(staleUpdate.body.data.name).toBe('Renamed after run');

    const stepEdit = await owner.agent.patch(`/v1/workflows/${created.body.data.id}`).send({
      version: 2,
      steps: [{ name: 'Replacement', type: 'agent', config: { agentId } }],
    });
    expect(stepEdit.status).toBe(409);
  });

  it('blocks workflow runs when a referenced agent is archived', async () => {
    const owner = await registerOwner(app);
    const agentId = await createAgent(owner);
    await owner.agent.patch(`/v1/agents/${agentId}`).send({ status: 'archived', version: 1 });

    const workflow = await owner.agent.post('/v1/workflows').send({
      name: 'Archived agent workflow',
      status: 'active',
      steps: [{ name: 'Run archived agent', type: 'agent', config: { agentId } }],
    });
    expect(workflow.status).toBe(201);

    const run = await owner.agent.post(`/v1/workflows/${workflow.body.data.id}/runs`).send({
      message: 'Should fail safely.',
    });
    expect(run.status).toBe(409);
    expect(run.body.error.code).toBe('AGENT_ARCHIVED');

    const runs = await owner.agent.get(`/v1/workflows/${workflow.body.data.id}/runs`);
    expect(runs.status).toBe(200);
    expect(runs.body.data).toHaveLength(0);
  });
});
