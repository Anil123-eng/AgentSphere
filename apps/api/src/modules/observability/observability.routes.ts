import { Router } from 'express';
import {
  observabilitySummarySchema,
  providerCallListQuerySchema,
  traceEventListQuerySchema,
  type ApiSuccess,
  type ObservabilitySummary,
  type ProviderCallListItem,
  type TraceEventListItem,
} from '@agentsphere/contracts';
import { authenticate } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  getObservabilitySummary,
  getProviderCallsForAgentRun,
  getTraceEventsForAgentRun,
  listProviderCalls,
  listTraceEvents,
} from './observability.service.js';

export const observabilityRouter = Router();
observabilityRouter.use(authenticate);

observabilityRouter.get('/trace-events', async (req, res) => {
  const input = parse(traceEventListQuerySchema, req.query);
  const result = await listTraceEvents(req.auth!, input);
  const body: ApiSuccess<TraceEventListItem[]> = {
    data: result.events,
    meta: { requestId: req.requestId, pagination: { page: input.page, pageSize: input.pageSize, total: result.total, totalPages: Math.max(1, Math.ceil(result.total / input.pageSize)) } },
  };
  res.json(body);
});

observabilityRouter.get('/provider-calls', async (req, res) => {
  const input = parse(providerCallListQuerySchema, req.query);
  const result = await listProviderCalls(req.auth!, input);
  const body: ApiSuccess<ProviderCallListItem[]> = {
    data: result.calls,
    meta: { requestId: req.requestId, pagination: { page: input.page, pageSize: input.pageSize, total: result.total, totalPages: Math.max(1, Math.ceil(result.total / input.pageSize)) } },
  };
  res.json(body);
});

observabilityRouter.get('/agent-runs/:agentRunId/trace-events', async (req, res) => {
  const { agentRunId } = req.params;
  const events = await getTraceEventsForAgentRun(req.auth!, agentRunId);
  const body: ApiSuccess<TraceEventListItem[]> = {
    data: events,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

observabilityRouter.get('/agent-runs/:agentRunId/provider-calls', async (req, res) => {
  const { agentRunId } = req.params;
  const calls = await getProviderCallsForAgentRun(req.auth!, agentRunId);
  const body: ApiSuccess<ProviderCallListItem[]> = {
    data: calls,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

observabilityRouter.get('/summary', async (req, res) => {
  const input = parse(observabilitySummarySchema, req.query);
  const summary = await getObservabilitySummary(req.auth!, input);
  const body: ApiSuccess<ObservabilitySummary> = {
    data: summary,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});
