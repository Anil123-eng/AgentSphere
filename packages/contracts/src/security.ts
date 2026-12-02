import { z } from 'zod';
import { uuidSchema } from './common.js';

export const apiKeyScopeSchema = z.enum([
  'runs:write',
  'runs:read',
  'agents:read',
  'agents:write',
  'tools:write',
  'approvals:decide',
]);

export const createApiKeySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    scopes: z.array(apiKeyScopeSchema).min(1, 'At least one scope is required'),
    expiresInDays: z.number().int().min(1).max(365).optional(),
  })
  .strict();

export const apiKeyParamSchema = z.object({ id: uuidSchema });

export const setToolSecretSchema = z
  .object({
    value: z.string().min(1, 'Secret value is required').max(4000),
  })
  .strict();

export const agentToolsSchema = z
  .object({
    toolIds: z.array(uuidSchema).max(50),
  })
  .strict();

export type ApiKeyScope = z.infer<typeof apiKeyScopeSchema>;
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
export type SetToolSecretInput = z.infer<typeof setToolSecretSchema>;
export type AgentToolsInput = z.infer<typeof agentToolsSchema>;

export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiKeyScope[];
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface CreatedApiKey extends ApiKey {
  key: string;
}