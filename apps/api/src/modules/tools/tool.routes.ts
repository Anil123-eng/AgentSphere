import { Router, type Request } from 'express';
import {
  createToolSchema,
  setToolSecretSchema,
  toolIdParamSchema,
  updateToolSchema,
  type ApiSuccess,
  type Tool,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  clearToolSecret,
  createTool,
  getTool,
  listTools,
  setToolSecret,
  updateTool,
} from './tool.service.js';

export const toolRouter = Router();
toolRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

toolRouter.get('/', async (req, res) => {
  const tools = await listTools(req.auth!);
  const body: ApiSuccess<Tool[]> = { data: tools, meta: { requestId: req.requestId } };
  res.json(body);
});

toolRouter.post('/', requireRoles('owner', 'builder'), async (req, res) => {
  const input = parse(createToolSchema, req.body);
  const tool = await createTool(req.auth!, input, auditMeta(req));
  const body: ApiSuccess<Tool> = { data: tool, meta: { requestId: req.requestId } };
  res.status(201).json(body);
});

toolRouter.get('/:id', async (req, res) => {
  const { id } = parse(toolIdParamSchema, req.params);
  const tool = await getTool(req.auth!, id);
  const body: ApiSuccess<Tool> = { data: tool, meta: { requestId: req.requestId } };
  res.json(body);
});

toolRouter.patch('/:id', requireRoles('owner', 'builder'), async (req, res) => {
  const { id } = parse(toolIdParamSchema, req.params);
  const input = parse(updateToolSchema, req.body);
  const tool = await updateTool(req.auth!, id, input, auditMeta(req));
  const body: ApiSuccess<Tool> = { data: tool, meta: { requestId: req.requestId } };
  res.json(body);
});

toolRouter.put('/:id/secret', requireRoles('owner', 'builder'), async (req, res) => {
  const { id } = parse(toolIdParamSchema, req.params);
  const input = parse(setToolSecretSchema, req.body);
  await setToolSecret(req.auth!, id, input.value, auditMeta(req));
  res.status(204).end();
});

toolRouter.delete('/:id/secret', requireRoles('owner', 'builder'), async (req, res) => {
  const { id } = parse(toolIdParamSchema, req.params);
  await clearToolSecret(req.auth!, id, auditMeta(req));
  res.status(204).end();
});
