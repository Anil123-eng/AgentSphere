import { z } from 'zod';
import { uuidSchema } from './common.js';

export const createAgentDelegationSchema = z.object({
  targetAgentId: uuidSchema,
});

export const agentDelegationParamSchema = z.object({ id: uuidSchema });

export const agentDelegationListQuerySchema = z.object({
  delegatingAgentId: uuidSchema.optional(),
  targetAgentId: uuidSchema.optional(),
});

export interface AgentDelegation {
  id: string;
  delegatingAgentId: string;
  delegatingAgentName: string;
  targetAgentId: string;
  targetAgentName: string;
  createdAt: string;
}

export type CreateAgentDelegationInput = z.infer<typeof createAgentDelegationSchema>;
export type AgentDelegationListQuery = z.infer<typeof agentDelegationListQuerySchema>;
