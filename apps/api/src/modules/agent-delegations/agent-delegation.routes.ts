import { Router, type Request } from 'express';
import {
  createAgentDelegationSchema,
  agentDelegationListQuerySchema,
  agentDelegationParamSchema,
  type ApiSuccess,
  type AgentDelegation,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  createAgentDelegation,
  deleteAgentDelegation,
  getAgentDelegation,
  listAgentDelegations,
} from './agent-delegation.service.js';

export const agentDelegationRouter = Router();
agentDelegationRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

agentDelegationRouter.get('/', async (req, res) => {
  const input = parse(agentDelegationListQuerySchema, req.query);
  const delegations = await listAgentDelegations(req.auth!, input);
  const body: ApiSuccess<AgentDelegation[]> = {
    data: delegations,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

agentDelegationRouter.post(
  '/',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(createAgentDelegationSchema, req.body);
    const delegation = await createAgentDelegation(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<AgentDelegation> = {
      data: delegation,
      meta: { requestId: req.requestId },
    };
    res.status(201).json(body);
  },
);

agentDelegationRouter.get('/:id', async (req, res) => {
  const { id } = parse(agentDelegationParamSchema, req.params);
  const delegation = await getAgentDelegation(req.auth!, id);
  const body: ApiSuccess<AgentDelegation> = {
    data: delegation,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

agentDelegationRouter.delete(
  '/:id',
  requireRoles('owner'),
  async (req, res) => {
    const { id } = parse(agentDelegationParamSchema, req.params);
    await deleteAgentDelegation(req.auth!, id, auditMeta(req));
    res.status(204).end();
  },
);
