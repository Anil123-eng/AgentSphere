import { z } from 'zod';
import { uuidSchema } from './common.js';

export const createKnowledgeDocumentSchema = z.object({
  sourceName: z.string().trim().min(2).max(120).optional(),
  title: z.string().trim().min(1).max(300),
  content: z.string().trim().min(20, 'Content must be at least 20 characters').max(200_000),
  mimeType: z.enum(['text/plain', 'text/markdown']).default('text/plain'),
});

export const knowledgeDocumentParamSchema = z.object({ id: uuidSchema });

export interface KnowledgeChunk {
  id: string;
  chunkIndex: number;
  content: string;
  tokenCount: number;
}

export interface KnowledgeDocument {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  mimeType: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  contentHash: string;
  chunkCount: number;
  characterCount: number;
  createdAt: string;
}

export interface KnowledgeDocumentDetail extends KnowledgeDocument {
  chunks: KnowledgeChunk[];
}

export type CreateKnowledgeDocumentInput = z.infer<typeof createKnowledgeDocumentSchema>;
