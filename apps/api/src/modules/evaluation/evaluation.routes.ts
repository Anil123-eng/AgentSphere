import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  createEvalCaseSchema,
  createEvalDatasetSchema,
  evalDatasetParamSchema,
  evalRunParamSchema,
  startEvalRunSchema,
  type ApiSuccess,
  type EvalCase,
  type EvalDataset,
  type EvalResult,
  type EvalRun,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  createEvalCase,
  createEvalDataset,
  getEvalDataset,
  getEvalResults,
  getEvalRun,
  listEvalCases,
  listEvalDatasets,
  listEvalRuns,
  startEvalRun,
} from './evaluation.service.js';

export const evaluationRouter = Router();
evaluationRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

// Datasets
evaluationRouter.get('/datasets', async (req, res) => {
  const datasets = await listEvalDatasets(req.auth!);
  const body: ApiSuccess<EvalDataset[]> = {
    data: datasets,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

evaluationRouter.post(
  '/datasets',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(createEvalDatasetSchema, req.body);
    const dataset = await createEvalDataset(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<EvalDataset> = {
      data: dataset,
      meta: { requestId: req.requestId },
    };
    res.status(201).json(body);
  },
);

evaluationRouter.get('/datasets/:id', async (req, res) => {
  const { id } = parse(evalDatasetParamSchema, req.params);
  const dataset = await getEvalDataset(req.auth!, id);
  const body: ApiSuccess<EvalDataset> = {
    data: dataset,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

// Cases
evaluationRouter.get('/datasets/:datasetId/cases', async (req, res) => {
  const { datasetId } = parse(z.object({ datasetId: z.string().uuid() }), req.params);
  const cases = await listEvalCases(datasetId);
  const body: ApiSuccess<EvalCase[]> = {
    data: cases,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

evaluationRouter.post(
  '/datasets/:datasetId/cases',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const { datasetId } = parse(z.object({ datasetId: z.string().uuid() }), req.params);
    const input = parse(createEvalCaseSchema, req.body);
    const case_ = await createEvalCase(req.auth!, datasetId, input, auditMeta(req));
    const body: ApiSuccess<EvalCase> = {
      data: case_,
      meta: { requestId: req.requestId },
    };
    res.status(201).json(body);
  },
);

// Runs
evaluationRouter.post(
  '/runs',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(startEvalRunSchema, req.body);
    const run = await startEvalRun(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<EvalRun> = {
      data: run,
      meta: { requestId: req.requestId },
    };
    res.status(201).json(body);
  },
);

evaluationRouter.get('/runs', async (req, res) => {
  const runs = await listEvalRuns(req.auth!);
  const body: ApiSuccess<EvalRun[]> = {
    data: runs,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

evaluationRouter.get('/runs/:id', async (req, res) => {
  const { id } = parse(evalRunParamSchema, req.params);
  const run = await getEvalRun(req.auth!, id);
  const body: ApiSuccess<EvalRun> = {
    data: run,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

evaluationRouter.get('/runs/:runId/results', async (req, res) => {
  const { runId } = parse(z.object({ runId: z.string().uuid() }), req.params);
  const results = await getEvalResults(runId);
  const body: ApiSuccess<EvalResult[]> = {
    data: results,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});
