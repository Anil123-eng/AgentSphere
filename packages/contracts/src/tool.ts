import { z } from 'zod';
import { uuidSchema } from './common.js';

export const toolKindSchema = z.enum(['http', 'builtin', 'mcp']);

export const createToolSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(3)
      .max(64)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .optional(),
    description: z.string().trim().max(1000).default(''),
    kind: toolKindSchema,
    endpointUrl: z.string().trim().url().max(2048).nullable().optional(),
    config: z.record(z.string(), z.unknown()).default({}),
    enabled: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'http' && !value.endpointUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['endpointUrl'],
        message: 'An HTTP endpoint URL is required for HTTP tools.',
      });
    }
    if (value.endpointUrl && !/^https?:\/\//.test(value.endpointUrl)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endpointUrl'],
        message: 'Only http and https URLs are supported.',
      });
    }
  });

export const updateToolSchema = z.object({
  description: z.string().trim().max(1000).optional(),
  endpointUrl: z.string().trim().url().max(2048).nullable().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  enabled: z.boolean().optional(),
});

export const toolIdParamSchema = z.object({ id: uuidSchema });

export const executeToolSchema = z
  .object({
    payload: z.record(z.string(), z.unknown()).default({}),
    timeoutSeconds: z.number().int().min(1).max(300).default(30),
  })
  .strict();

export interface Tool {
  id: string;
  name: string;
  slug: string;
  description: string;
  kind: z.infer<typeof toolKindSchema>;
  endpointUrl: string | null;
  config: Record<string, unknown>;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ToolExecutionResult {
  toolId: string;
  toolName: string;
  status: 'succeeded' | 'failed' | 'timeout';
  output: Record<string, unknown> | null;
  errorMessage: string | null;
  latencyMs: number | null;
  startedAt: string;
  finishedAt: string | null;
}

export type ToolKind = z.infer<typeof toolKindSchema>;
export type CreateToolInput = z.infer<typeof createToolSchema>;
export type UpdateToolInput = z.infer<typeof updateToolSchema>;
export type ExecuteToolInput = z.infer<typeof executeToolSchema>;
