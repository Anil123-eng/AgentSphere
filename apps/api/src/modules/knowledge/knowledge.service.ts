import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type {
  CreateKnowledgeDocumentInput,
  KnowledgeChunk,
  KnowledgeDocument,
  KnowledgeDocumentDetail,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { conflict, notFound } from '../../lib/errors.js';
import { chunkDocument } from './knowledge.client.js';

interface DocumentRow {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  mimeType: string;
  status: KnowledgeDocument['status'];
  contentHash: string;
  characterCount: number;
  chunkCount: string;
  createdAt: Date;
}

interface ChunkRow {
  id: string;
  chunkIndex: number;
  content: string;
  tokenCount: number;
}

const DOCUMENT_SELECT = `
  SELECT d.id, d.source_id AS "sourceId", s.name AS "sourceName", d.title,
         d.mime_type AS "mimeType", d.status, d.content_hash AS "contentHash",
         char_length(d.content) AS "characterCount",
         (SELECT count(*)::text FROM knowledge_chunks c WHERE c.document_id = d.id) AS "chunkCount",
         d.created_at AS "createdAt"
  FROM knowledge_documents d
  JOIN knowledge_sources s ON s.id = d.source_id
`;

function mapDocument(row: DocumentRow): KnowledgeDocument {
  return {
    id: row.id,
    sourceId: row.sourceId,
    sourceName: row.sourceName,
    title: row.title,
    mimeType: row.mimeType,
    status: row.status,
    contentHash: row.contentHash,
    chunkCount: Number(row.chunkCount),
    characterCount: Number(row.characterCount),
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

async function findDocument(
  db: Db,
  organizationId: string,
  documentId: string,
): Promise<KnowledgeDocumentDetail> {
  const result = await db.query<DocumentRow>(
    `${DOCUMENT_SELECT} WHERE d.organization_id = $1 AND d.id = $2`,
    [organizationId, documentId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Knowledge document not found.');

  const chunks = await db.query<ChunkRow>(
    `SELECT id, chunk_index AS "chunkIndex", content, token_count AS "tokenCount"
     FROM knowledge_chunks
     WHERE organization_id = $1 AND document_id = $2
     ORDER BY chunk_index ASC`,
    [organizationId, documentId],
  );

  return {
    ...mapDocument(row),
    chunks: chunks.rows.map(
      (chunk): KnowledgeChunk => ({
        id: chunk.id,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        tokenCount: chunk.tokenCount,
      }),
    ),
  };
}

export async function listDocuments(auth: AuthContext): Promise<KnowledgeDocument[]> {
  const result = await query<DocumentRow>(
    `${DOCUMENT_SELECT}
     WHERE d.organization_id = $1
     ORDER BY d.created_at DESC`,
    [auth.organizationId],
  );
  return result.rows.map(mapDocument);
}

export async function getDocument(
  auth: AuthContext,
  documentId: string,
): Promise<KnowledgeDocumentDetail> {
  return findDocument({ query } as unknown as Db, auth.organizationId, documentId);
}

export async function createDocument(
  auth: AuthContext,
  input: CreateKnowledgeDocumentInput,
  meta: { ip?: string; requestId?: string },
): Promise<KnowledgeDocumentDetail> {
  const contentHash = createHash('sha256').update(input.content).digest('hex');
  const { chunks, provider } = await chunkDocument(input.content);

  try {
    return await withTransaction(async (client) => {
      const sourceId = await findOrCreateSource(
        client,
        auth.organizationId,
        input.sourceName ?? 'Manual uploads',
      );

      const documentResult = await client.query<{ id: string }>(
        `INSERT INTO knowledge_documents
           (organization_id, source_id, title, mime_type, content, content_hash, status, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, 'ready', $7)
         RETURNING id`,
        [
          auth.organizationId,
          sourceId,
          input.title,
          input.mimeType,
          input.content,
          contentHash,
          JSON.stringify({ chunkProvider: provider, chunkCount: chunks.length }),
        ],
      );
      const documentId = documentResult.rows[0]!.id;

      for (const chunk of chunks) {
        await client.query(
          `INSERT INTO knowledge_chunks
             (organization_id, document_id, chunk_index, content, token_count, metadata)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            auth.organizationId,
            documentId,
            chunk.index,
            chunk.content,
            chunk.tokenCount,
            JSON.stringify({ chunkProvider: provider }),
          ],
        );
      }

      await recordAudit(client, {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'knowledge.document.created',
        resourceType: 'knowledge_document',
        resourceId: documentId,
        metadata: { title: input.title, chunks: chunks.length, chunkProvider: provider },
        ...(meta.ip ? { ip: meta.ip } : {}),
        ...(meta.requestId ? { requestId: meta.requestId } : {}),
      });

      return findDocument(client, auth.organizationId, documentId);
    });
  } catch (error) {
    if (isUniqueViolation(error, 'knowledge_documents_source_id_content_hash_key')) {
      throw conflict('This exact document content has already been uploaded to this source.');
    }
    throw error;
  }
}

async function findOrCreateSource(
  client: PoolClient,
  organizationId: string,
  name: string,
): Promise<string> {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM knowledge_sources
     WHERE organization_id = $1 AND name = $2
     ORDER BY created_at ASC LIMIT 1`,
    [organizationId, name],
  );
  if (existing.rows[0]) return existing.rows[0].id;

  const created = await client.query<{ id: string }>(
    `INSERT INTO knowledge_sources (organization_id, name, kind, config, status)
     VALUES ($1, $2, 'upload', '{}'::jsonb, 'active')
     RETURNING id`,
    [organizationId, name],
  );
  return created.rows[0]!.id;
}

export async function deleteDocument(
  auth: AuthContext,
  documentId: string,
  meta: { ip?: string; requestId?: string },
): Promise<void> {
  await withTransaction(async (client) => {
    const result = await client.query<{ title: string }>(
      `DELETE FROM knowledge_documents
       WHERE organization_id = $1 AND id = $2
       RETURNING title`,
      [auth.organizationId, documentId],
    );
    if (!result.rows[0]) throw notFound('Knowledge document not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'knowledge.document.deleted',
      resourceType: 'knowledge_document',
      resourceId: documentId,
      metadata: { title: result.rows[0].title },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });
  });
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505' &&
    'constraint' in error &&
    (error as { constraint?: string }).constraint === constraint
  );
}
