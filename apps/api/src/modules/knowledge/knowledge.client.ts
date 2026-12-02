import { config } from '../../config.js';
import { logger } from '../../lib/logger.js';

export interface Chunk {
  index: number;
  content: string;
  tokenCount: number;
}

export interface ChunkResult {
  chunks: Chunk[];
  provider: 'fastapi' | 'local';
}

interface FastApiChunk {
  index: number;
  content: string;
  token_count: number;
}

function estimateTokens(value: string): number {
  return Math.max(1, Math.ceil(value.length / 4));
}

export function localChunk(text: string, chunkSize = 900): Chunk[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  for (const paragraph of paragraphs) {
    const block = paragraph.trim();
    if (!block) continue;
    if (current && current.length + block.length + 2 > chunkSize) {
      chunks.push(current);
      current = block;
    } else {
      current = current ? `${current}\n\n${block}` : block;
    }
  }
  if (current) chunks.push(current);

  return chunks.map((content, index) => ({
    index,
    content,
    tokenCount: estimateTokens(content),
  }));
}

export async function chunkDocument(text: string): Promise<ChunkResult> {
  try {
    const response = await fetch(`${config.knowledgeServiceUrl}/v1/chunk`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.knowledgeServiceToken}`,
      },
      body: JSON.stringify({ text, preserve_paragraphs: true }),
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      throw new Error(`Knowledge service returned ${response.status}`);
    }

    const payload = (await response.json()) as { chunks?: FastApiChunk[] };
    if (!Array.isArray(payload.chunks) || payload.chunks.length === 0) {
      throw new Error('Knowledge service returned no chunks');
    }

    return {
      chunks: payload.chunks.map((chunk) => ({
        index: chunk.index,
        content: chunk.content,
        tokenCount: chunk.token_count,
      })),
      provider: 'fastapi',
    };
  } catch (error) {
    logger.warn(
      { err: error, service: config.knowledgeServiceUrl },
      'Knowledge service unavailable; using deterministic local chunking fallback',
    );
    return { chunks: localChunk(text), provider: 'local' };
  }
}
