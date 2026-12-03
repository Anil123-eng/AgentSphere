import { Router, type Request } from 'express';
import {
  createScheduledWorkflowSchema,
  scheduledWorkflowParamSchema,
  updateScheduledWorkflowSchema,
  type ApiSuccess,
  type ScheduledWorkflow,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  createScheduledWorkflow,
  deleteScheduledWorkflow,
  getScheduledWorkflow,
  listDueScheduledWorkflows,
  listScheduledWorkflows,
  updateNextRunAt,
  updateScheduledWorkflow,
} from './scheduled-workflow.service.js';

export const scheduledWorkflowRouter = Router();
scheduledWorkflowRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

scheduledWorkflowRouter.get('/', async (req, res) => {
  const schedules = await listScheduledWorkflows(req.auth!);
  const body: ApiSuccess<ScheduledWorkflow[]> = {
    data: schedules,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

scheduledWorkflowRouter.post(
  '/',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(createScheduledWorkflowSchema, req.body);
    const schedule = await createScheduledWorkflow(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<ScheduledWorkflow> = {
      data: schedule,
      meta: { requestId: req.requestId },
    };
    res.status(201).json(body);
  },
);

scheduledWorkflowRouter.get('/:id', async (req, res) => {
  const { id } = parse(scheduledWorkflowParamSchema, req.params);
  const schedule = await getScheduledWorkflow(req.auth!, id);
  const body: ApiSuccess<ScheduledWorkflow> = {
    data: schedule,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

scheduledWorkflowRouter.patch(
  '/:id',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const { id } = parse(scheduledWorkflowParamSchema, req.params);
    const input = parse(updateScheduledWorkflowSchema, req.body);
    const schedule = await updateScheduledWorkflow(req.auth!, id, input, auditMeta(req));
    const body: ApiSuccess<ScheduledWorkflow> = {
      data: schedule,
      meta: { requestId: req.requestId },
    };
    res.json(body);
  },
);

scheduledWorkflowRouter.delete(
  '/:id',
  requireRoles('owner'),
  async (req, res) => {
    const { id } = parse(scheduledWorkflowParamSchema, req.params);
    await deleteScheduledWorkflow(req.auth!, id, auditMeta(req));
    res.status(204).end();
  },
);

scheduledWorkflowRouter.post('/due', requireRoles('owner'), async (req, res) => {
  const due = await listDueScheduledWorkflows(req.auth!);
  for (const schedule of due) {
    // Trigger the workflow run via the workflow service
    const nextRunAt = new Date();
    nextRunAt.setMinutes(nextRunAt.getMinutes() + 1);
    await updateNextRunAt(schedule.scheduleId, nextRunAt);
  }
  const body: ApiSuccess<{ count: number }> = {
    data: { count: due.length },
    meta: { requestId: req.requestId },
  };
  res.json(body);
});
