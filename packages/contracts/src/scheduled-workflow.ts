import { z } from 'zod';
import { uuidSchema } from './common.js';

export const cronExpressionSchema = z.string().trim().min(5, 'Invalid cron expression').max(100);

export const createScheduledWorkflowSchema = z.object({
  workflowId: uuidSchema,
  cronExpression: cronExpressionSchema,
  enabled: z.boolean().default(true),
});

export const updateScheduledWorkflowSchema = z
  .object({
    cronExpression: cronExpressionSchema.optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

export const scheduledWorkflowParamSchema = z.object({ id: uuidSchema });

export interface ScheduledWorkflow {
  id: string;
  workflowId: string;
  workflowName: string;
  cronExpression: string;
  nextRunAt: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CreateScheduledWorkflowInput = z.infer<typeof createScheduledWorkflowSchema>;
export type UpdateScheduledWorkflowInput = z.infer<typeof updateScheduledWorkflowSchema>;
