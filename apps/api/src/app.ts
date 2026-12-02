import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { metricsMiddleware } from './lib/metrics.js';
import { apiRateLimiter } from './middleware/rate-limit.js';
import { originGuard } from './middleware/origin-guard.js';
import { requestContext } from './middleware/request-context.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { agentRouter } from './modules/agents/agent.routes.js';
import { organizationRouter, platformRouter } from './modules/organizations/organization.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { openApiDocument } from './openapi.js';

export function createApp(): express.Express {
  const app = express();

  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestContext);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      credentials: true,
      origin: (origin, callback) => {
        if (!origin || config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(originGuard);
  app.use(pinoHttp({ logger, autoLogging: !config.isTest }));
  app.use(metricsMiddleware);
  app.use(apiRateLimiter);

  app.get('/', (_req, res) => {
    res.json({
      name: 'AgentSphere API',
      version: '0.1.0',
      documentation: '/api-docs',
      openapi: '/openapi.json',
      health: '/healthz',
    });
  });

  app.use(healthRouter);
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, { customSiteTitle: 'AgentSphere API' }),
  );
  app.get('/openapi.json', (_req, res) => res.json(openApiDocument));

  app.use('/v1/auth', authRouter);
  app.use('/v1/organizations', organizationRouter);
  app.use('/v1/agents', agentRouter);
  app.use('/v1/platform', platformRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
