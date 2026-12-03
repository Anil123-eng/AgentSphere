import { Router, type Request } from 'express';
import {
  checkQuotaSchema,
  createQuotaConfigSchema,
  recordUsageSchema,
  updateQuotaConfigSchema,
  type ApiSuccess,
  type CostSnapshot,
  type QuotaCheckResult,
  type QuotaConfig,
  type UsageRecord,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  checkQuota,
  getCostSnapshots,
  getQuotaConfig,
  getUsage,
  recordCostSnapshot,
  recordUsage,
  setQuotaConfig,
  updateQuotaConfig,
} from './quota.service.js';

export const quotaRouter = Router();
quotaRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

// Config
quotaRouter.get('/config', async (req, res) => {
  const config = await getQuotaConfig(req.auth!);
  const body: ApiSuccess<QuotaConfig | null> = {
    data: config,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

quotaRouter.post(
  '/config',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(createQuotaConfigSchema, req.body);
    const config = await setQuotaConfig(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<QuotaConfig> = { data: config, meta: { requestId: req.requestId } };
    res.status(201).json(body);
  },
);

quotaRouter.patch(
  '/config',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(updateQuotaConfigSchema, req.body);
    const config = await updateQuotaConfig(req.auth!, req.auth!.organizationId, input, auditMeta(req));
    const body: ApiSuccess<QuotaConfig> = { data: config, meta: { requestId: req.requestId } };
    res.json(body);
  },
);

// Usage
quotaRouter.get('/usage', async (req, res) => {
  const usage = await getUsage(req.auth!);
  const body: ApiSuccess<UsageRecord[]> = { data: usage, meta: { requestId: req.requestId } };
  res.json(body);
});

quotaRouter.post(
  '/usage',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(recordUsageSchema, req.body);
    const usage = await recordUsage(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<UsageRecord> = { data: usage, meta: { requestId: req.requestId } };
    res.status(201).json(body);
  },
);

// Check quota before starting a run
quotaRouter.post(
  '/check',
  requireRoles('owner', 'builder', 'operator'),
  async (req, res) => {
    const input = parse(checkQuotaSchema, req.body);
    const result = await checkQuota(req.auth!, input);
    const body: ApiSuccess<QuotaCheckResult> = {
      data: result,
      meta: { requestId: req.requestId },
    };
    res.json(body);
  },
);

// Cost snapshots
quotaRouter.get('/costs', async (req, res) => {
  const costs = await getCostSnapshots(req.auth!);
  const body: ApiSuccess<CostSnapshot[]> = { data: costs, meta: { requestId: req.requestId } };
  res.json(body);
});

export { recordCostSnapshot };
