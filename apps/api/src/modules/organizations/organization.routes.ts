import { Router, type Request } from 'express';
import {
  memberListQuerySchema,
  updateOrganizationSchema,
  type ApiSuccess,
  type Member,
  type Organization,
  type PlatformOrganization,
} from '@agentsphere/contracts';
import { authenticate, requirePlatformAdmin, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  getOrganization,
  listMembers,
  listPlatformOrganizations,
  updateOrganization,
} from './organization.service.js';

export const organizationRouter = Router();
export const platformRouter = Router();

organizationRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

organizationRouter.get('/current', async (req, res) => {
  const organization = await getOrganization(req.auth!);
  const body: ApiSuccess<Organization> = {
    data: organization,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

organizationRouter.patch('/current', requireRoles('owner'), async (req, res) => {
  const input = parse(updateOrganizationSchema, req.body);
  const organization = await updateOrganization(req.auth!, input, auditMeta(req));
  const body: ApiSuccess<Organization> = {
    data: organization,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

organizationRouter.get('/current/members', async (req, res) => {
  const input = parse(memberListQuerySchema, req.query);
  const members = await listMembers(req.auth!, input.role);
  const body: ApiSuccess<Member[]> = {
    data: members,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

platformRouter.use(authenticate, requirePlatformAdmin);

platformRouter.get('/organizations', async (req, res) => {
  const organizations = await listPlatformOrganizations();
  const body: ApiSuccess<PlatformOrganization[]> = {
    data: organizations,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});
