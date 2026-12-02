import { afterAll, beforeAll, beforeEach } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = 'test-only-jwt-secret-that-is-at-least-32-characters-long';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://agentsphere:agentsphere_dev_password@localhost:55432/agentsphere_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379';
process.env.KNOWLEDGE_SERVICE_TOKEN = 'test-knowledge-service-token';
process.env.ACCESS_TOKEN_TTL_MINUTES = '15';
process.env.REFRESH_TOKEN_TTL_DAYS = '30';

const { closeDatabase, query } = await import('../src/db/client.js');
const { runMigrations } = await import('../src/db/migrate.js');

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  await query('TRUNCATE TABLE organizations, users RESTART IDENTITY CASCADE');
});

afterAll(async () => {
  await closeDatabase();
});
