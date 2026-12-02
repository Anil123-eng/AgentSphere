import { Router } from 'express';
import { query } from '../../db/client.js';
import { pingRedis } from '../../lib/redis.js';
import { metricsHandler } from '../../lib/metrics.js';

export const healthRouter = Router();

const startedAt = Date.now();

healthRouter.get('/healthz', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'agentsphere-api',
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/readyz', async (_req, res) => {
  const checks = { database: false, redis: false };
  try {
    await query('SELECT 1');
    checks.database = true;
  } catch {
    checks.database = false;
  }
  checks.redis = await pingRedis();

  const ready = checks.database && checks.redis;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    checks,
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/metrics', metricsHandler);
