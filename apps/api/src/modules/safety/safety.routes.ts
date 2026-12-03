import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  checkExecutionSchema,
  circuitBreakerParamSchema,
  executionGuardParamSchema,
  executionGuardSchema,
  incidentParamSchema,
  recordCircuitBreakerEventSchema,
  recordIncidentSchema,
  type ApiSuccess,
  type CircuitBreaker,
  type ExecutionGuard,
  type Incident,
  type SafetyCheckResult,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  checkExecution,
  createExecutionGuard,
  getCircuitBreaker,
  getExecutionGuard,
  getIncident,
  listCircuitBreakers,
  listIncidents,
  recordCircuitBreakerEvent,
  recordIncident,
  resolveIncident,
} from './safety.service.js';

export const safetyRouter = Router();
safetyRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

// Circuit breakers
safetyRouter.get('/circuit-breakers', async (_req, res) => {
  const breakers = await listCircuitBreakers();
  const body: ApiSuccess<CircuitBreaker[]> = {
    data: breakers,
    meta: { requestId: _req.requestId },
  };
  res.json(body);
});

safetyRouter.get(
  '/circuit-breakers/:providerId',
  async (req, res) => {
    const { providerId } = parse(circuitBreakerParamSchema, req.params);
    const breaker = await getCircuitBreaker(providerId);
    const body: ApiSuccess<CircuitBreaker | null> = {
      data: breaker,
      meta: { requestId: req.requestId },
    };
    res.json(body);
  },
);

safetyRouter.post(
  '/circuit-breakers/:providerId/events',
  requireRoles('owner', 'builder', 'operator'),
  async (req, res) => {
    const { providerId } = parse(circuitBreakerParamSchema, req.params);
    const input = parse(recordCircuitBreakerEventSchema, req.body);
    const result = await recordCircuitBreakerEvent(req.auth!, { ...input, providerId }, auditMeta(req));
    const body: ApiSuccess<CircuitBreaker> = { data: result, meta: { requestId: req.requestId } };
    res.json(body);
  },
);

// Execution guards
safetyRouter.post(
  '/execution-guards',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(executionGuardSchema, req.body);
    const guard = await createExecutionGuard(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<ExecutionGuard> = { data: guard, meta: { requestId: req.requestId } };
    res.status(201).json(body);
  },
);

safetyRouter.get(
  '/execution-guards/:id',
  async (req, res) => {
    const { id } = parse(executionGuardParamSchema, req.params);
    const guard = await getExecutionGuard(id);
    const body: ApiSuccess<ExecutionGuard | null> = {
      data: guard,
      meta: { requestId: req.requestId },
    };
    res.json(body);
  },
);

safetyRouter.post(
  '/execution-guards/check',
  requireRoles('owner', 'builder', 'operator'),
  async (req, res) => {
    const input = parse(checkExecutionSchema, req.body);
    const result = await checkExecution(req.auth!, input);
    const body: ApiSuccess<SafetyCheckResult> = {
      data: result,
      meta: { requestId: req.requestId },
    };
    res.json(body);
  },
);

// Incidents
safetyRouter.post(
  '/incidents',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const input = parse(recordIncidentSchema, req.body);
    const incident = await recordIncident(req.auth!, input, auditMeta(req));
    const body: ApiSuccess<Incident> = { data: incident, meta: { requestId: req.requestId } };
    res.status(201).json(body);
  },
);

safetyRouter.get('/incidents', async (req, res) => {
  const incidents = await listIncidents(req.auth!);
  const body: ApiSuccess<Incident[]> = { data: incidents, meta: { requestId: req.requestId } };
  res.json(body);
});

safetyRouter.get(
  '/incidents/:id',
  async (req, res) => {
    const { id } = parse(incidentParamSchema, req.params);
    const incident = await getIncident(req.auth!, id);
    const body: ApiSuccess<Incident> = { data: incident, meta: { requestId: req.requestId } };
    res.json(body);
  },
);

safetyRouter.patch(
  '/incidents/:id/resolve',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const { id } = parse(incidentParamSchema, req.params);
    const { resolution } = parse(
      z.object({ resolution: z.string().trim().min(1).max(2000) }),
      req.body,
    );
    const incident = await resolveIncident(req.auth!, id, resolution, auditMeta(req));
    const body: ApiSuccess<Incident> = { data: incident, meta: { requestId: req.requestId } };
    res.json(body);
  },
);
