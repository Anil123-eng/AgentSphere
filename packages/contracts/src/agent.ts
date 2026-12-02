import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from './common.js';

export const agentStatusSchema = z.enum(['draft', 'active', 'archived']);

export const agentSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const createAgentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: agentSlugSchema.optional(),
  description: z.string().trim().max(2000).optional().default(''),
  model: z.string().trim().min(1).max(120).default('gpt-4.1-mini'),
  providerId: uuidSchema.nullable().optional(),
  systemPrompt: z.string().trim().min(1).max(50_000),
  temperature: z.number().min(0).max(2).default(0.2),
  maxOutputTokens: z.number().int().min(64).max(32_000).default(1024),
  status: agentStatusSchema.default('draft'),
});

export const updateAgentSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    model: z.string().trim().min(1).max(120).optional(),
    providerId: uuidSchema.nullable().optional(),
    temperature: z.number().min(0).max(2).optional(),
    maxOutputTokens: z.number().int().min(64).max(32_000).optional(),
    status: agentStatusSchema.optional(),
    version: z.number().int().min(1),
  })
  .strict();

export const createPromptVersionSchema = z.object({
  content: z.string().trim().min(1).max(50_000),
  variables: z.record(z.string(), z.string()).default({}),
  changeNote: z.string().trim().max(500).optional(),
});

export const agentListQuerySchema = paginationQuerySchema.extend({
  status: agentStatusSchema.optional(),
  q: z.string().trim().max(120).optional(),
});

export const promptVersionParamSchema = z.object({
  id: uuidSchema,
  version: z.coerce.number().int().min(1),
});

export const agentIdParamSchema = z.object({
  id: uuidSchema,
});

export interface PromptVersion {
  id: string;
  version: number;
  content: string;
  variables: Record<string, string>;
  changeNote: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface Agent {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: z.infer<typeof agentStatusSchema>;
  model: string;
  providerId: string | null;
  temperature: number;
  maxOutputTokens: number;
  version: number;
  currentPrompt: PromptVersion | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AgentStatus = z.infer<typeof agentStatusSchema>;
export type CreateAgentInput = z.infer<typeof createAgentSchema>;
export type UpdateAgentInput = z.infer<typeof updateAgentSchema>;
export type CreatePromptVersionInput = z.infer<typeof createPromptVersionSchema>;
export type AgentListQuery = z.infer<typeof agentListQuerySchema>;
