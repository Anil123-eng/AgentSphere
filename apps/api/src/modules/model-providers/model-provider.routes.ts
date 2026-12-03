import { Router, type Request } from 'express';
import {
  createModelProviderSchema,
  modelProviderListQuerySchema,
  modelProviderParamSchema,
  updateModelProviderSchema,
  type ApiSuccess,
  type ModelProvider,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  createModelProvider,
  deleteModelProvider,
  getModelProvider,
  listModelProviders,
  updateModelProvider,
} from './model-provider.service.js';

export const modelProviderRouter = Router();
modelProviderRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

modelProviderRouter.get('/', async (req, res) => {
  const input = parse(modelProviderListQuerySchema, req.query);
  const providers = await listModelProviders(req.auth!, input);
  const body: ApiSuccess<ModelProvider[]> = {
    data: providers,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

modelProviderRouter.post(
  '/',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(createModelProviderSchema, req.body);
    const provider = await createModelProvider(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<ModelProvider> = {
      data: provider,
      meta: { requestId: req.requestId },
    };
    res.status(201).json(body);
  },
);

modelProviderRouter.get('/:id', async (req, res) => {
  const { id } = parse(modelProviderParamSchema, req.params);
  const provider = await getModelProvider(req.auth!, id);
  const body: ApiSuccess<ModelProvider> = {
    data: provider,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

modelProviderRouter.patch(
  '/:id',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const { id } = parse(modelProviderParamSchema, req.params);
    const input = parse(updateModelProviderSchema, req.body);
    const provider = await updateModelProvider(req.auth!, id, input, auditMeta(req));
    const body: ApiSuccess<ModelProvider> = {
      data: provider,
      meta: { requestId: req.requestId },
    };
    res.json(body);
  },
);

modelProviderRouter.delete(
  '/:id',
  requireRoles('owner'),
  async (req, res) => {
    const { id } = parse(modelProviderParamSchema, req.params);
    await deleteModelProvider(req.auth!, id, auditMeta(req));
    res.status(204).end();
  },
);
