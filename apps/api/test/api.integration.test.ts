import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { query } from '../src/db/client.js';
import { extractCookie, registerOwner } from './helpers.js';

const app = createApp();

describe('AgentSphere API integration', () => {
  it('registers a tenant, authenticates with cookies and returns the session', async () => {
    const suffix = randomUUID().slice(0, 8);
    const http = request.agent(app);

    const registration = await http.post('/v1/auth/register').send({
      email: `owner-${suffix}@example.test`,
      password: 'CorrectHorse9!',
      displayName: 'Test Owner',
      organizationName: 'Acme Test',
      organizationSlug: `acme-${suffix}`,
    });

    expect(registration.status).toBe(201);
    expect(registration.body.data.organization.role).toBe('owner');
    expect(registration.headers['set-cookie']).toBeDefined();
    expect(registration.body.data).not.toHaveProperty('password');
    expect(JSON.stringify(registration.body)).not.toContain('CorrectHorse9!');

    const me = await http.get('/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(`owner-${suffix}@example.test`);
    expect(me.headers['x-request-id']).toBeTruthy();
  });

  it('rejects duplicate email and duplicate organization slug', async () => {
    const existing = await registerOwner(app);
    const duplicateEmail = await request(app)
      .post('/v1/auth/register')
      .send({
        email: existing.session.user.email,
        password: 'CorrectHorse9!',
        displayName: 'Another Owner',
        organizationName: 'Other Org',
        organizationSlug: `other-${randomUUID().slice(0, 8)}`,
      });
    expect(duplicateEmail.status).toBe(409);
    expect(duplicateEmail.body.error.code).toBe('CONFLICT');

    const duplicateSlug = await request(app)
      .post('/v1/auth/register')
      .send({
        email: `unique-${randomUUID().slice(0, 8)}@example.test`,
        password: 'CorrectHorse9!',
        displayName: 'Another Owner',
        organizationName: 'Other Org',
        organizationSlug: existing.session.organization.slug,
      });
    expect(duplicateSlug.status).toBe(409);
  });

  it('rejects bad credentials without revealing whether the email exists', async () => {
    const owner = await registerOwner(app);
    const response = await request(app).post('/v1/auth/login').send({
      email: owner.session.user.email,
      password: 'ThisIsWrong9!',
    });
    expect(response.status).toBe(401);
    expect(response.body.error.message).toBe('Email or password is incorrect.');
  });

  it('supports the agent and immutable prompt-version lifecycle', async () => {
    const owner = await registerOwner(app);

    const created = await owner.agent.post('/v1/agents').send({
      name: 'Support Concierge',
      description: 'Answers support questions',
      systemPrompt: 'You are a support agent for {{company}}.',
      status: 'active',
      model: 'gpt-4.1-mini',
      temperature: 0.2,
      maxOutputTokens: 1024,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.currentPrompt.version).toBe(1);
    const agentId = created.body.data.id as string;

    const list = await owner.agent.get('/v1/agents?page=1&pageSize=10');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.meta.pagination.total).toBe(1);

    const prompt = await owner.agent.post(`/v1/agents/${agentId}/prompts`).send({
      content: 'You are a careful support agent. Cite knowledge.',
      changeNote: 'Tighten grounding',
      variables: { company: 'Acme' },
    });
    expect(prompt.status).toBe(201);
    expect(prompt.body.data.version).toBe(2);

    const detail = await owner.agent.get(`/v1/agents/${agentId}`);
    expect(detail.body.data.currentPrompt.version).toBe(2);
    expect(detail.body.data.currentPrompt.changeNote).toBe('Tighten grounding');

    const history = await owner.agent.get(`/v1/agents/${agentId}/prompts`);
    expect(history.body.data.map((item: { version: number }) => item.version)).toEqual([2, 1]);

    const updated = await owner.agent.patch(`/v1/agents/${agentId}`).send({
      name: 'Support Concierge v2',
      version: detail.body.data.version,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.version).toBe(detail.body.data.version + 1);

    const stale = await owner.agent.patch(`/v1/agents/${agentId}`).send({
      name: 'Stale update',
      version: detail.body.data.version,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
  });

  it('keeps tenants isolated and enforces read-only auditor role', async () => {
    const tenantA = await registerOwner(app);
    const tenantB = await registerOwner(app);

    const created = await tenantA.agent.post('/v1/agents').send({
      name: 'Tenant A private agent',
      systemPrompt: 'Private to tenant A.',
    });
    const agentId = created.body.data.id as string;

    const crossTenantRead = await tenantB.agent.get(`/v1/agents/${agentId}`);
    expect(crossTenantRead.status).toBe(404);
    const crossTenantWrite = await tenantB.agent.patch(`/v1/agents/${agentId}`).send({
      name: 'Hijacked',
      version: 1,
    });
    expect(crossTenantWrite.status).toBe(404);

    const auditorSuffix = randomUUID().slice(0, 8);
    const auditor = await request(app)
      .post('/v1/auth/register')
      .send({
        email: `auditor-${auditorSuffix}@example.test`,
        password: 'CorrectHorse9!',
        displayName: 'Auditor',
        organizationName: 'Auditor Org',
        organizationSlug: `auditor-${auditorSuffix}`,
      });
    expect(auditor.status).toBe(201);

    await query(
      `INSERT INTO memberships (organization_id, user_id, role)
       VALUES ($1, $2, 'auditor')`,
      [tenantA.session.organization.id, auditor.body.data.user.id],
    );

    const auditorHttp = request.agent(app);
    const login = await auditorHttp.post('/v1/auth/login').send({
      email: `auditor-${auditorSuffix}@example.test`,
      password: 'CorrectHorse9!',
      organizationSlug: tenantA.session.organization.slug,
    });
    expect(login.status).toBe(200);

    const auditorList = await auditorHttp.get('/v1/agents');
    expect(auditorList.status).toBe(200);
    expect(auditorList.body.data).toHaveLength(1);

    const auditorCreate = await auditorHttp.post('/v1/agents').send({
      name: 'Should not exist',
      systemPrompt: 'Denied.',
    });
    expect(auditorCreate.status).toBe(403);
  });

  it('rotates refresh tokens and revokes the family when a token is reused', async () => {
    const owner = await registerOwner(app);
    const login = await request(app).post('/v1/auth/login').send({
      email: owner.session.user.email,
      password: owner.password,
      organizationSlug: owner.session.organization.slug,
    });
    expect(login.status).toBe(200);

    const originalRefresh = extractCookie(login, 'as_refresh');
    const refreshed = await request(app).post('/v1/auth/refresh').set('Cookie', originalRefresh);
    expect(refreshed.status).toBe(200);
    const rotatedRefresh = extractCookie(refreshed, 'as_refresh');
    expect(rotatedRefresh).not.toBe(originalRefresh);

    const reuse = await request(app).post('/v1/auth/refresh').set('Cookie', originalRefresh);
    expect(reuse.status).toBe(401);

    const afterFamilyRevocation = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', rotatedRefresh);
    expect(afterFamilyRevocation.status).toBe(401);
  });

  it('requires an authenticated platform administrator for the tenant directory', async () => {
    const owner = await registerOwner(app);
    const forbidden = await owner.agent.get('/v1/platform/organizations');
    expect(forbidden.status).toBe(403);

    await query('UPDATE users SET platform_admin = true WHERE id = $1', [owner.session.user.id]);
    const login = await owner.agent.post('/v1/auth/login').send({
      email: owner.session.user.email,
      password: owner.password,
      organizationSlug: owner.session.organization.slug,
    });
    expect(login.status).toBe(200);

    const allowed = await owner.agent.get('/v1/platform/organizations');
    expect(allowed.status).toBe(200);
    expect(allowed.body.data).toHaveLength(1);
    expect(allowed.body.data[0].agentCount).toBe(0);
  });
});
