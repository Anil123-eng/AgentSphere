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
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  getAgentRun,
  getUsageSummary,
  listAgentRuns,
  startAgentRun,
} from './run.service.js';

export const runRouter = Router();
runRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

runRouter.post(
  '/agents/:id/runs',
  requireRoles('owner', 'builder', 'operator'),
  async (req, res) => {
    const { id } = parse(agentIdParamSchema, req.params);
    const input = parse(startAgentRunSchema, req.body);
    const run = await startAgentRun(req.auth!, id, input, auditMeta(req));
    const body: ApiSuccess<AgentRunDetail> = {
      data: run,
      meta: { requestId: req.requestId },
    };
    res.status(201).json(body);
  },
);

runRouter.get('/agents/:id/runs', async (req, res) => {
  const { id } = parse(agentIdParamSchema, req.params);
  const input = parse(agentRunListQuerySchema, { ...req.query, agentId: id });
  const result = await listAgentRuns(req.auth!, input);
  const body: ApiSuccess<AgentRun[]> = {
    data: result.runs,
    meta: { requestId: req.requestId, pagination: result.pagination },
  };
  res.json(body);
});

runRouter.get('/runs', async (req, res) => {
  const input = parse(agentRunListQuerySchema, req.query);
  const result = await listAgentRuns(req.auth!, input);
  const body: ApiSuccess<AgentRun[]> = {
    data: result.runs,
    meta: { requestId: req.requestId, pagination: result.pagination },
  };
  res.json(body);
});

runRouter.get('/runs/:id', async (req, res) => {
  const { id } = parse(agentRunParamSchema, req.params);
  const run = await getAgentRun(req.auth!, id);
  const body: ApiSuccess<AgentRunDetail> = {
    data: run,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

runRouter.get('/usage/summary', async (req, res) => {
  const summary = await getUsageSummary(req.auth!);
  const body: ApiSuccess<UsageSummary> = {
    data: summary,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});
