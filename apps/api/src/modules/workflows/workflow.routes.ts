import { Router, type Request } from 'express';
import {
  cancelWorkflowRunSchema,
  createWorkflowSchema,
  startWorkflowRunSchema,
  updateWorkflowSchema,
  workflowIdParamSchema,
  workflowRunListQuerySchema,
  type ApiSuccess,
  type Workflow,
  type WorkflowRun,
  type WorkflowRunDetail,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  cancelWorkflowRun,
  createWorkflow,
  getWorkflow,
  getWorkflowRun,
  listWorkflows,
  listWorkflowRuns,
  startWorkflowRun,
  updateWorkflow,
} from './workflow.service.js';

export const workflowRouter = Router();
workflowRouter.use(authenticate);

export const workflowRunRouter = Router();
workflowRunRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

workflowRouter.get('/', async (req, res) => {
  const workflows = await listWorkflows(req.auth!);
  const body: ApiSuccess<Workflow[]> = { data: workflows, meta: { requestId: req.requestId } };
  res.json(body);
});

workflowRouter.post('/', requireRoles('owner', 'builder'), async (req, res) => {
  const input = parse(createWorkflowSchema, req.body);
  const workflow = await createWorkflow(req.auth!, input, auditMeta(req));
  const body: ApiSuccess<Workflow> = { data: workflow, meta: { requestId: req.requestId } };
  res.status(201).json(body);
});

workflowRouter.get('/:id/runs', async (req, res) => {
  const { id } = parse(workflowIdParamSchema, req.params);
  const query = parse(workflowRunListQuerySchema, req.query);
  const result = await listWorkflowRuns(req.auth!, { ...query, workflowId: id });
  const body: ApiSuccess<WorkflowRun[]> = {
    data: result.runs,
    meta: { requestId: req.requestId, pagination: result.pagination },
  };
  res.json(body);
});

workflowRouter.post(
  '/:id/runs',
  requireRoles('owner', 'builder', 'operator'),
  async (req, res) => {
    const { id } = parse(workflowIdParamSchema, req.params);
    const input = parse(startWorkflowRunSchema, req.body);
    const idempotencyKey = req.get('Idempotency-Key') ?? undefined;
    const { run, replayed } = await startWorkflowRun(req.auth!, id, input, auditMeta(req), idempotencyKey);
    const body: ApiSuccess<WorkflowRunDetail> = {
      data: run,
      meta: { requestId: req.requestId },
    };
    res.status(replayed ? 200 : 201).json(body);
  },
);

workflowRouter.get('/:id', async (req, res) => {
  const { id } = parse(workflowIdParamSchema, req.params);
  const workflow = await getWorkflow(req.auth!, id);
  const body: ApiSuccess<Workflow> = { data: workflow, meta: { requestId: req.requestId } };
  res.json(body);
});

workflowRouter.patch('/:id', requireRoles('owner', 'builder'), async (req, res) => {
  const { id } = parse(workflowIdParamSchema, req.params);
  const input = parse(updateWorkflowSchema, req.body);
  const workflow = await updateWorkflow(req.auth!, id, input, auditMeta(req));
  const body: ApiSuccess<Workflow> = { data: workflow, meta: { requestId: req.requestId } };
  res.json(body);
});

workflowRunRouter.get('/', async (req, res) => {
  const query = parse(workflowRunListQuerySchema, req.query);
  const result = await listWorkflowRuns(req.auth!, query);
  const body: ApiSuccess<WorkflowRun[]> = {
    data: result.runs,
    meta: { requestId: req.requestId, pagination: result.pagination },
  };
  res.json(body);
});

workflowRunRouter.get('/:id', async (req, res) => {
  const { id } = parse(workflowIdParamSchema, req.params);
  const run = await getWorkflowRun(req.auth!, id);
  const body: ApiSuccess<WorkflowRunDetail> = {
    data: run,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

workflowRunRouter.post(
  '/:id/cancel',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const { id } = parse(workflowIdParamSchema, req.params);
    const input = parse(cancelWorkflowRunSchema, req.body ?? {});
    const run = await cancelWorkflowRun(req.auth!, id, input.reason);
    const body: ApiSuccess<WorkflowRunDetail> = {
      data: run,
      meta: { requestId: req.requestId },
    };
    res.json(body);
  },
);
