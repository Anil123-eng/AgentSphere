import { z } from 'zod';
import { uuidSchema } from './common.js';

export const modelProviderKindSchema = z.enum([
  'openai',
  'anthropic',
  'azure_openai',
  'ollama',
  'custom',
]);

export const createModelProviderSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    kind: modelProviderKindSchema,
    baseUrl: z.string().trim().url().max(2048).nullable().optional(),
    credentialRef: z.string().trim().max(500).optional(),
    config: z.record(z.string(), z.unknown()).default({}),
    enabled: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.kind !== 'ollama' && value.baseUrl && !/^https?:\/\//.test(value.baseUrl)) {
      ctx.addIssue({
        code: 'custom',
        path: ['baseUrl'],
        message: 'Only http and https URLs are supported.',
      });
    }
  });

export const updateModelProviderSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    kind: modelProviderKindSchema.optional(),
    baseUrl: z.string().trim().url().max(2048).nullable().optional(),
    credentialRef: z.string().trim().max(500).optional(),
    config: z.record(z.string(), z.unknown()).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

export const modelProviderParamSchema = z.object({ id: uuidSchema });

export const modelProviderListQuerySchema = z.object({
  enabled: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((value) => {
      if (value === 'true' || value === true) return true;
      if (value === 'false' || value === false) return false;
      return undefined;
    }),
  kind: modelProviderKindSchema.optional(),
});

export interface ModelProvider {
  id: string;
  name: string;
  slug: string;
  kind: z.infer<typeof modelProviderKindSchema>;
  baseUrl: string | null;
  credentialRef: string | null;
  config: Record<string, unknown>;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ModelProviderKind = z.infer<typeof modelProviderKindSchema>;
export type CreateModelProviderInput = z.infer<typeof createModelProviderSchema>;
export type UpdateModelProviderInput = z.infer<typeof updateModelProviderSchema>;
export type ModelProviderListQuery = z.infer<typeof modelProviderListQuerySchema>;
