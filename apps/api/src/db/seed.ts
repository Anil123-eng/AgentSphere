import type { PoolClient } from 'pg';
import { hashPassword } from '../lib/password.js';
import { closeDatabase, withTransaction } from './client.js';
import { logger } from '../lib/logger.js';

const ownerEmail = (process.env.SEED_OWNER_EMAIL ?? 'owner@demo.agentsphere.dev').toLowerCase();
const ownerPassword = process.env.SEED_OWNER_PASSWORD ?? 'DemoPassw0rd!';
const organizationName = process.env.SEED_ORG_NAME ?? 'Demo Organization';
const organizationSlug = (process.env.SEED_ORG_SLUG ?? 'demo').toLowerCase();

interface SeedAgent {
  name: string;
  slug: string;
  description: string;
  model: string;
  status: 'draft' | 'active';
  prompt: string;
}

const sampleAgents: SeedAgent[] = [
  {
    name: 'Support Concierge',
    slug: 'support-concierge',
    description: 'Answers customer product questions with citations from the help centre.',
    model: 'gpt-4.1-mini',
    status: 'active',
    prompt:
      'You are a patient support concierge for {{company}}. Answer only from the supplied knowledge. If the answer is unavailable, say so and offer to escalate to a human.',
  },
  {
    name: 'Renewal Analyst',
    slug: 'renewal-analyst',
    description: 'Summarizes account health and drafts renewal talking points for operators.',
    model: 'gpt-4.1-mini',
    status: 'draft',
    prompt:
      'Analyse the supplied account context. Return a concise health summary, commercial risks, and three renewal talking points. Never invent usage figures.',
  },
];

async function seed(client: PoolClient): Promise<void> {
  let organizationId: string;
  const existingOrg = await client.query<{ id: string }>(
    'SELECT id FROM organizations WHERE slug = $1',
    [organizationSlug],
  );

  if (existingOrg.rows[0]) {
    organizationId = existingOrg.rows[0].id;
    await client.query('UPDATE organizations SET name = $1 WHERE id = $2', [
      organizationName,
      organizationId,
    ]);
  } else {
    const inserted = await client.query<{ id: string }>(
      'INSERT INTO organizations (name, slug, plan) VALUES ($1, $2, $3) RETURNING id',
      [organizationName, organizationSlug, 'pro'],
    );
    organizationId = inserted.rows[0]!.id;
  }

  const passwordHash = await hashPassword(ownerPassword);
  const existingUser = await client.query<{ id: string }>(
    'SELECT id FROM users WHERE lower(email) = lower($1)',
    [ownerEmail],
  );

  let userId: string;
  if (existingUser.rows[0]) {
    userId = existingUser.rows[0].id;
    await client.query(
      'UPDATE users SET password_hash = $1, display_name = $2, platform_admin = true WHERE id = $3',
      [passwordHash, 'Demo Owner', userId],
    );
  } else {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, display_name, platform_admin)
       VALUES ($1, $2, $3, true) RETURNING id`,
      [ownerEmail, passwordHash, 'Demo Owner'],
    );
    userId = inserted.rows[0]!.id;
  }

  await client.query(
    `INSERT INTO memberships (organization_id, user_id, role)
     VALUES ($1, $2, 'owner')
     ON CONFLICT (organization_id, user_id) DO UPDATE SET role = 'owner'`,
    [organizationId, userId],
  );

  for (const agent of sampleAgents) {
    const existingAgent = await client.query<{ id: string }>(
      'SELECT id FROM agents WHERE organization_id = $1 AND slug = $2',
      [organizationId, agent.slug],
    );
    if (existingAgent.rows[0]) continue;

    const insertedAgent = await client.query<{ id: string }>(
      `INSERT INTO agents
         (organization_id, name, slug, description, status, model, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        organizationId,
        agent.name,
        agent.slug,
        agent.description,
        agent.status,
        agent.model,
        userId,
      ],
    );
    const agentId = insertedAgent.rows[0]!.id;

    const insertedPrompt = await client.query<{ id: string }>(
      `INSERT INTO agent_prompt_versions
         (organization_id, agent_id, version, content, variables, change_note, created_by)
       VALUES ($1, $2, 1, $3, $4::jsonb, 'Initial seed prompt', $5)
       RETURNING id`,
      [organizationId, agentId, agent.prompt, JSON.stringify({ company: 'AgentSphere' }), userId],
    );

    await client.query('UPDATE agents SET current_prompt_version_id = $1 WHERE id = $2', [
      insertedPrompt.rows[0]!.id,
      agentId,
    ]);
  }

  await client.query(
    `INSERT INTO audit_logs (organization_id, actor_user_id, action, resource_type, metadata)
     VALUES ($1, $2, 'demo.seeded', 'organization', $3::jsonb)`,
    [organizationId, userId, JSON.stringify({ slug: organizationSlug })],
  );

  logger.info(
    {
      organization: organizationName,
      organizationSlug,
      ownerEmail,
      ownerPassword,
    },
    'Demo data is ready',
  );
}

try {
  await withTransaction(seed);
  logger.info('Seed complete. Change the demo password before using a public deployment.');
} catch (error) {
  logger.error({ err: error }, 'Seed failed');
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
