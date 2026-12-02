import { randomUUID } from 'node:crypto';
import request, { type Agent } from 'supertest';
import type { Express } from 'express';
import type { SessionPayload } from '@agentsphere/contracts';

export interface TestSession {
  agent: Agent;
  session: SessionPayload;
  password: string;
}

export async function registerOwner(
  app: Express,
  suffix = randomUUID().slice(0, 8),
): Promise<TestSession> {
  const httpAgent = request.agent(app);
  const password = 'CorrectHorse9!';
  const response = await httpAgent.post('/v1/auth/register').send({
    email: `owner-${suffix}@example.test`,
    password,
    displayName: `Owner ${suffix}`,
    organizationName: `Test Organization ${suffix}`,
    organizationSlug: `test-org-${suffix}`,
  });

  if (response.status !== 201) {
    throw new Error(`Registration failed: ${response.status} ${JSON.stringify(response.body)}`);
  }

  return {
    agent: httpAgent,
    session: response.body.data as SessionPayload,
    password,
  };
}

export function extractCookie(response: request.Response, name: string): string {
  const setCookie = response.headers['set-cookie'];
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Cookie ${name} was not set`);
  return cookie.split(';')[0] ?? '';
}
