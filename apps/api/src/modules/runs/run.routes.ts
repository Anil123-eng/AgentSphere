import { Router, type Request } from 'express';
import {
  agentIdParamSchema,
  agentRunListQuerySchema,
  agentRunParamSchema,
  startAgentRunSchema,
  type AgentRun,
  type AgentRunDetail,
  type ApiSuccess,
  type UsageSummary,
} from '@agentsphere/contracts';
import { authenticateAny, requireScope } from '../../middleware/api-key-auth.js';
import { requireRoles } from '../../middleware/authenticate.js';
import { AppError } from '../../lib/errors.js';
import { parse } from '../../lib/validation.js';
import {
  getAgentRun,
  getUsageSummary,
  listAgentRuns,
  startAgentRun,
} from './run.service.js';

export const runRouter = Router();
runRouter.use(authenticateAny);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

function readIdempotencyKey(req: Request): string | undefined {
  const header = req.get('Idempotency-Key');
  if (!header) return undefined;
  const trimmed = header.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 128) {
    throw new AppError(400, 'INVALID_IDEMPOTENCY_KEY', 'The Idempotency-Key header is too long.');
  }
  return trimmed;
}

runRouter.post(
  '/agents/:id/runs',
  requireRoles('owner', 'builder', 'operator'),
  requireScope('runs:write'),
  async (req, res) => {
    const { id } = parse(agentIdParamSchema, req.params);
    const input = parse(startAgentRunSchema, req.body);
    const idempotencyKey = readIdempotencyKey(req);
    const result = await startAgentRun(req.auth!, id, input, auditMeta(req), idempotencyKey);
    const body: ApiSuccess<AgentRunDetail> = {
      data: result.detail,
      meta: { requestId: req.requestId },
    };
    res.status(result.replayed ? 200 : 201).json(body);
  },
);

runRouter.get('/agents/:id/runs', requireScope('runs:read'), async (req, res) => {
  const { id } = parse(agentIdParamSchema, req.params);
  const input = parse(agentRunListQuerySchema, { ...req.query, agentId: id });
  const result = await listAgentRuns(req.auth!, input);
  const body: ApiSuccess<AgentRun[]> = {
    data: result.runs,
    meta: { requestId: req.requestId, pagination: result.pagination },
  };
  res.json(body);
});

runRouter.get('/runs', requireScope('runs:read'), async (req, res) => {
  const input = parse(agentRunListQuerySchema, req.query);
  const result = await listAgentRuns(req.auth!, input);
  const body: ApiSuccess<AgentRun[]> = {
    data: result.runs,
    meta: { requestId: req.requestId, pagination: result.pagination },
  };
  res.json(body);
});

runRouter.get('/runs/:id', requireScope('runs:read'), async (req, res) => {
  const { id } = parse(agentRunParamSchema, req.params);
  const run = await getAgentRun(req.auth!, id);
  const body: ApiSuccess<AgentRunDetail> = {
    data: run,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

runRouter.get('/usage/summary', requireScope('runs:read'), async (req, res) => {
  const summary = await getUsageSummary(req.auth!);
  const body: ApiSuccess<UsageSummary> = {
    data: summary,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});
