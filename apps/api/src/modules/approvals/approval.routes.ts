import { Router, type Request } from 'express';
import {
  approvalListQuerySchema,
  approvalParamSchema,
  decideApprovalSchema,
  type ApiSuccess,
  type Approval,
  type ApprovalEvent,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  decideApproval,
  getApproval,
  listApprovalEvents,
  listApprovals,
} from './approval.service.js';

export const approvalRouter = Router();
approvalRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

approvalRouter.get('/', async (req, res) => {
  const input = parse(approvalListQuerySchema, req.query);
  const approvals = await listApprovals(req.auth!, input);
  const body: ApiSuccess<Approval[]> = {
    data: approvals,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

approvalRouter.get('/:id', async (req, res) => {
  const { id } = parse(approvalParamSchema, req.params);
  const approval = await getApproval(req.auth!, id);
  const body: ApiSuccess<Approval> = {
    data: approval,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

approvalRouter.get('/:id/events', async (req, res) => {
  const { id } = parse(approvalParamSchema, req.params);
  const events = await listApprovalEvents(req.auth!, id);
  const body: ApiSuccess<ApprovalEvent[]> = {
    data: events,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

approvalRouter.post('/:id/decision', requireRoles('owner', 'builder'), async (req, res) => {
  const { id } = parse(approvalParamSchema, req.params);
  const input = parse(decideApprovalSchema, req.body);
  const approval = await decideApproval(req.auth!, id, input, auditMeta(req));
  const body: ApiSuccess<Approval> = {
    data: approval,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});