import { Router, type Request } from 'express';
import {
  changePlanSchema,
  invoiceListQuerySchema,
  invoiceParamSchema,
  type ApiSuccess,
  type Subscription,
  type SubscriptionEvent,
  type SubscriptionInvoice,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  changePlan,
  generateInvoice,
  getInvoice,
  getSubscription,
  listInvoices,
  listSubscriptionEvents,
  payInvoice,
} from './subscription.service.js';

export const subscriptionRouter = Router();
subscriptionRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

subscriptionRouter.get('/', async (req, res) => {
  const subscription = await getSubscription(req.auth!);
  const body: ApiSuccess<Subscription> = {
    data: subscription,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

subscriptionRouter.post('/plan', requireRoles('owner'), async (req, res) => {
  const input = parse(changePlanSchema, req.body);
  const subscription = await changePlan(req.auth!, input, auditMeta(req));
  const body: ApiSuccess<Subscription> = {
    data: subscription,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

subscriptionRouter.get('/events', async (req, res) => {
  const events = await listSubscriptionEvents(req.auth!);
  const body: ApiSuccess<SubscriptionEvent[]> = {
    data: events,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

subscriptionRouter.get('/invoices', async (req, res) => {
  const input = parse(invoiceListQuerySchema, req.query);
  const invoices = await listInvoices(req.auth!, input);
  const body: ApiSuccess<SubscriptionInvoice[]> = {
    data: invoices,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

subscriptionRouter.post('/invoices', requireRoles('owner'), async (req, res) => {
  const invoice = await generateInvoice(req.auth!, auditMeta(req));
  const body: ApiSuccess<SubscriptionInvoice> = {
    data: invoice,
    meta: { requestId: req.requestId },
  };
  res.status(201).json(body);
});

subscriptionRouter.get('/invoices/:id', async (req, res) => {
  const { id } = parse(invoiceParamSchema, req.params);
  const invoice = await getInvoice(req.auth!, id);
  const body: ApiSuccess<SubscriptionInvoice> = {
    data: invoice,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

subscriptionRouter.post('/invoices/:id/pay', requireRoles('owner'), async (req, res) => {
  const { id } = parse(invoiceParamSchema, req.params);
  const invoice = await payInvoice(req.auth!, id, auditMeta(req));
  const body: ApiSuccess<SubscriptionInvoice> = {
    data: invoice,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});