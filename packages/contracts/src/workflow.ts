import { z } from 'zod';
import { uuidSchema } from './common.js';

export const workflowStatusSchema = z.enum(['draft', 'active', 'archived']);
export const workflowStepTypeSchema = z.enum(['agent', 'tool', 'approval']);

export const workflowStepInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    type: workflowStepTypeSchema,
    config: z
      .object({
        agentId: uuidSchema.optional(),
        toolId: uuidSchema.optional(),
        message: z.string().trim().max(2000).optional(),
        title: z.string().trim().min(2).max(200).optional(),
        description: z.string().trim().max(1000).optional(),
        timeoutSeconds: z.number().int().min(1).max(3600).optional(),
        idempotencyKey: z.string().trim().max(128).optional(),
      })
      .default({}),
  })
  .superRefine((step, ctx) => {
    if (step.type === 'agent' && !step.config.agentId) {
      ctx.addIssue({ code: 'custom', path: ['config', 'agentId'], message: 'Select an agent.' });
    }
    if (step.type === 'tool' && !step.config.toolId) {
      ctx.addIssue({ code: 'custom', path: ['config', 'toolId'], message: 'Select a tool.' });
    }
  });

export const createWorkflowSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).default(''),
  status: workflowStatusSchema.default('draft'),
  steps: z.array(workflowStepInputSchema).min(1).max(20),
});

export const updateWorkflowSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  status: workflowStatusSchema.optional(),
  steps: z.array(workflowStepInputSchema).min(1).max(20).optional(),
  version: z.number().int().min(1),
});

export const startWorkflowRunSchema = z.object({
  message: z.string().trim().min(1).max(5000),
  idempotencyKey: z.string().trim().max(128).optional(),
});

export const cancelWorkflowRunSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const workflowIdParamSchema = z.object({ id: uuidSchema });

export const workflowRunListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  workflowId: uuidSchema.optional(),
});

export interface WorkflowStep {
  id: string;
  position: number;
  name: string;
  type: z.infer<typeof workflowStepTypeSchema>;
  config: {
    agentId?: string;
    toolId?: string;
    message?: string;
    title?: string;
    description?: string;
    timeoutSeconds?: number;
    idempotencyKey?: string;
  };
}

export interface Workflow {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: z.infer<typeof workflowStatusSchema>;
  version: number;
  steps: WorkflowStep[];
  createdAt: string;
  updatedAt: string;
}

export type WorkflowStatus = z.infer<typeof workflowStatusSchema>;
export type WorkflowStepType = z.infer<typeof workflowStepTypeSchema>;
export type CreateWorkflowInput = z.infer<typeof createWorkflowSchema>;
export type UpdateWorkflowInput = z.infer<typeof updateWorkflowSchema>;
export type WorkflowStepInput = z.infer<typeof workflowStepInputSchema>;
export type WorkflowRunListQuery = z.infer<typeof workflowRunListQuerySchema>;
export type StartWorkflowRunInput = z.infer<typeof startWorkflowRunSchema>;
export type CancelWorkflowRunInput = z.infer<typeof cancelWorkflowRunSchema>;
