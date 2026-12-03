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
import { toolRouter } from './modules/tools/tool.routes.js';
import { toolExecutionRouter } from './modules/tools/tool-execution.routes.js';
import { scheduledWorkflowRouter } from './modules/scheduled-workflows/scheduled-workflow.routes.js';
import { agentDelegationRouter } from './modules/agent-delegations/agent-delegation.routes.js';
import { evaluationRouter } from './modules/evaluation/evaluation.routes.js';
import { knowledgeRouter } from './modules/knowledge/knowledge.routes.js';
import {
  workflowRouter,
  workflowRunRouter,
} from './modules/workflows/workflow.routes.js';
import { modelProviderRouter } from './modules/model-providers/model-provider.routes.js';
import { observabilityRouter } from './modules/observability/observability.routes.js';
import { runRouter } from './modules/runs/run.routes.js';
import { approvalRouter } from './modules/approvals/approval.routes.js';
import { apiKeyRouter } from './modules/apikeys/api-key.routes.js';
import { subscriptionRouter } from './modules/subscription/subscription.routes.js';
import { quotaRouter } from './modules/quota/quota.routes.js';
import { safetyRouter } from './modules/safety/safety.routes.js';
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
  // Run routes are mounted before the agent router so that /v1/agents/:id/runs is
  // handled by the run router (which accepts scoped API keys) rather than being
  // intercepted by the session-only agent router middleware.
  app.use('/v1', runRouter);
  app.use('/v1/agents', agentRouter);
  app.use('/v1/tools', toolRouter);
  app.use('/v1/tools', toolExecutionRouter);
  app.use('/v1/scheduled-workflows', scheduledWorkflowRouter);
  app.use('/v1/agent-delegations', agentDelegationRouter);
  app.use('/v1/evaluation', evaluationRouter);
  app.use('/v1/quota', quotaRouter);
  app.use('/v1/safety', safetyRouter);
  app.use('/v1/model-providers', modelProviderRouter);
  app.use('/v1/knowledge', knowledgeRouter);
  app.use('/v1/workflows', workflowRouter);
  app.use('/v1/workflow-runs', workflowRunRouter);
  app.use('/v1/model-providers', modelProviderRouter);
  app.use('/v1/observability', observabilityRouter);
  app.use('/v1/platform', platformRouter);
  app.use('/v1/subscription', subscriptionRouter);
  app.use('/v1/approvals', approvalRouter);
  app.use('/v1/api-keys', apiKeyRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
