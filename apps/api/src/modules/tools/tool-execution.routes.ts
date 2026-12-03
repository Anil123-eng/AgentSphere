import { Router } from 'express';
import {
  executeToolSchema,
  toolIdParamSchema,
  type ApiSuccess,
  type ToolExecutionResult,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { requireScope } from '../../middleware/api-key-auth.js';
import { parse } from '../../lib/validation.js';
import { executeTool } from './tool-execution.service.js';

export const toolExecutionRouter = Router();
toolExecutionRouter.use(authenticate);

toolExecutionRouter.post(
  '/:id/execute',
  requireRoles('owner', 'builder', 'operator'),
  requireScope('tools:write'),
  async (req, res) => {
    const { id } = parse(toolIdParamSchema, req.params);
    const input = parse(executeToolSchema, req.body);
    const result = await executeTool(req.auth!, id, input, {
      ...(req.ip ? { ip: req.ip } : {}),
      requestId: req.requestId,
    });
    const body: ApiSuccess<ToolExecutionResult> = {
      data: result,
      meta: { requestId: req.requestId },
    };
    res.json(body);
  },
);
