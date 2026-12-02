import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

const envCandidates = [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../../.env'),
  resolve(process.cwd(), '../.env'),
];

for (const candidate of envCandidates) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false, quiet: true });
  }
}

const optionalBooleanString = z
  .enum(['true', 'false'])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === 'true'));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_URL: z.string().url().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://agentsphere:agentsphere_dev_password@localhost:55432/agentsphere'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must contain at least 32 characters'),
  SECRET_ENCRYPTION_KEY: z
    .string()
    .min(1, 'SECRET_ENCRYPTION_KEY must be a base64-encoded 32-byte key')
    .default('MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY='),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  KNOWLEDGE_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  KNOWLEDGE_SERVICE_TOKEN: z.string().min(8).default('local-knowledge-service-token'),
  COOKIE_SECURE: optionalBooleanString,
  TRUST_PROXY: optionalBooleanString,
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  MIGRATIONS_DIR: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${problems}`);
}

const env = parsed.data;

export const config = {
  nodeEnv: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  logLevel: env.LOG_LEVEL,
  port: env.PORT,
  webUrl: env.WEB_URL,
  corsOrigins: [
    ...new Set([env.WEB_URL, ...env.CORS_ORIGINS.split(',').map((o) => o.trim())]),
  ].filter(Boolean),
  databaseUrl: env.DATABASE_URL,
  redisUrl: env.REDIS_URL,
  jwtSecret: env.JWT_SECRET,
  secretEncryptionKey: env.SECRET_ENCRYPTION_KEY,
  accessTokenTtlMinutes: env.ACCESS_TOKEN_TTL_MINUTES,
  refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
  knowledgeServiceUrl: env.KNOWLEDGE_SERVICE_URL,
  knowledgeServiceToken: env.KNOWLEDGE_SERVICE_TOKEN,
  cookieSecure: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
  trustProxy: env.TRUST_PROXY ?? false,
  dbPoolMax: env.DB_POOL_MAX,
  migrationsDir: env.MIGRATIONS_DIR,
} as const;

export type AppConfig = typeof config;
