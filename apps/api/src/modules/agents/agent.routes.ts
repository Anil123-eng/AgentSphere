import { Router, type Request } from 'express';
import {
  agentIdParamSchema,
  agentListQuerySchema,
  agentToolsSchema,
  createAgentSchema,
  createPromptVersionSchema,
  promptVersionParamSchema,
  updateAgentSchema,
  type Agent,
  type ApiSuccess,
  type PageMeta,
  type PromptVersion,
  type Tool,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  createAgent,
  createPromptVersion,
  getAgent,
  getPromptVersion,
  listAgentTools,
  listAgents,
  listPromptVersions,
  setAgentTools,
  updateAgent,
} from './agent.service.js';

export const agentRouter = Router();
agentRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

agentRouter.get('/', async (req, res) => {
  const input = parse(agentListQuerySchema, req.query);
  const result = await listAgents(req.auth!, input);
  const body: ApiSuccess<Agent[]> & { meta: { pagination: PageMeta } } = {
    data: result.agents,
    meta: { requestId: req.requestId, pagination: result.pagination },
  };
  res.json(body);
});

agentRouter.post('/', requireRoles('owner', 'builder'), async (req, res) => {
  const input = parse(createAgentSchema, req.body);
  const agent = await createAgent(req.auth!, input, auditMeta(req));
  const body: ApiSuccess<Agent> = {
    data: agent,
    meta: { requestId: req.requestId },
  };
  res.status(201).json(body);
});

agentRouter.get('/:id/prompts', async (req, res) => {
  const { id } = parse(agentIdParamSchema, req.params);
  const prompts = await listPromptVersions(req.auth!, id);
  const body: ApiSuccess<PromptVersion[]> = {
    data: prompts,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

agentRouter.post('/:id/prompts', requireRoles('owner', 'builder'), async (req, res) => {
  const { id } = parse(agentIdParamSchema, req.params);
  const input = parse(createPromptVersionSchema, req.body);
  const prompt = await createPromptVersion(req.auth!, id, input, auditMeta(req));
  const body: ApiSuccess<PromptVersion> = {
    data: prompt,
    meta: { requestId: req.requestId },
  };
  res.status(201).json(body);
});

agentRouter.get('/:id/prompts/:version', async (req, res) => {
  const { id, version } = parse(promptVersionParamSchema, req.params);
  const prompt = await getPromptVersion(req.auth!, id, version);
  const body: ApiSuccess<PromptVersion> = {
    data: prompt,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

agentRouter.get('/:id/tools', async (req, res) => {
  const { id } = parse(agentIdParamSchema, req.params);
  const tools = await listAgentTools(req.auth!, id);
  const body: ApiSuccess<Tool[]> = {
    data: tools,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

agentRouter.put('/:id/tools', requireRoles('owner', 'builder'), async (req, res) => {
  const { id } = parse(agentIdParamSchema, req.params);
  const input = parse(agentToolsSchema, req.body);
  const tools = await setAgentTools(req.auth!, id, input.toolIds, auditMeta(req));
  const body: ApiSuccess<Tool[]> = {
    data: tools,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

agentRouter.get('/:id', async (req, res) => {
  const { id } = parse(agentIdParamSchema, req.params);
  const agent = await getAgent(req.auth!, id);
  const body: ApiSuccess<Agent> = {
    data: agent,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

agentRouter.patch('/:id', requireRoles('owner', 'builder'), async (req, res) => {
  const { id } = parse(agentIdParamSchema, req.params);
  const input = parse(updateAgentSchema, req.body);
  const agent = await updateAgent(req.auth!, id, input, auditMeta(req));
  const body: ApiSuccess<Agent> = {
    data: agent,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});
