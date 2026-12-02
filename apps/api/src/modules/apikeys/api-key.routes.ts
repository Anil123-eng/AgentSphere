import { Router, type Request } from 'express';
import {
  apiKeyParamSchema,
  createApiKeySchema,
  type ApiKey,
  type ApiSuccess,
  type CreatedApiKey,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import { createApiKey, listApiKeys, revokeApiKey } from './api-key.service.js';

export const apiKeyRouter = Router();
apiKeyRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

apiKeyRouter.get('/', async (req, res) => {
  const keys = await listApiKeys(req.auth!);
  const body: ApiSuccess<ApiKey[]> = {
    data: keys,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

apiKeyRouter.post('/', requireRoles('owner'), async (req, res) => {
  const input = parse(createApiKeySchema, req.body);
  const created = await createApiKey(req.auth!, input, auditMeta(req));
  const body: ApiSuccess<CreatedApiKey> = {
    data: created,
    meta: { requestId: req.requestId },
  };
  res.status(201).json(body);
});

apiKeyRouter.post('/:id/revoke', requireRoles('owner'), async (req, res) => {
  const { id } = parse(apiKeyParamSchema, req.params);
  const revoked = await revokeApiKey(req.auth!, id, auditMeta(req));
  const body: ApiSuccess<ApiKey> = {
    data: revoked,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});