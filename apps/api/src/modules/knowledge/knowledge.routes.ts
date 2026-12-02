import { Router, type Request } from 'express';
import {
  createKnowledgeDocumentSchema,
  knowledgeDocumentParamSchema,
  type ApiSuccess,
  type KnowledgeDocument,
  type KnowledgeDocumentDetail,
} from '@agentsphere/contracts';
import { authenticate, requireRoles } from '../../middleware/authenticate.js';
import { parse } from '../../lib/validation.js';
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
} from './knowledge.service.js';

export const knowledgeRouter = Router();
knowledgeRouter.use(authenticate);

function auditMeta(req: Request): { ip?: string; requestId: string } {
  return {
    ...(req.ip ? { ip: req.ip } : {}),
    requestId: req.requestId,
  };
}

knowledgeRouter.get('/documents', async (req, res) => {
  const documents = await listDocuments(req.auth!);
  const body: ApiSuccess<KnowledgeDocument[]> = {
    data: documents,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

knowledgeRouter.post('/documents', requireRoles('owner', 'builder'), async (req, res) => {
  const input = parse(createKnowledgeDocumentSchema, req.body);
  const document = await createDocument(req.auth!, input, auditMeta(req));
  const body: ApiSuccess<KnowledgeDocumentDetail> = {
    data: document,
    meta: { requestId: req.requestId },
  };
  res.status(201).json(body);
});

knowledgeRouter.get('/documents/:id', async (req, res) => {
  const { id } = parse(knowledgeDocumentParamSchema, req.params);
  const document = await getDocument(req.auth!, id);
  const body: ApiSuccess<KnowledgeDocumentDetail> = {
    data: document,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

knowledgeRouter.delete(
  '/documents/:id',
  requireRoles('owner', 'builder'),
  async (req, res) => {
    const { id } = parse(knowledgeDocumentParamSchema, req.params);
    await deleteDocument(req.auth!, id, auditMeta(req));
    res.status(204).end();
  },
);
