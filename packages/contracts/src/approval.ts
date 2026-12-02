import { z } from 'zod';
import { uuidSchema } from './common.js';

export const approvalStatusSchema = z.enum([
  'pending',
  'approved',
  'rejected',
  'expired',
  'cancelled',
]);

export const approvalDecisionSchema = z.enum(['approved', 'rejected']);

export const decideApprovalSchema = z
  .object({
    decision: approvalDecisionSchema,
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const approvalParamSchema = z.object({ id: uuidSchema });

export const approvalListQuerySchema = z.object({
  status: approvalStatusSchema.optional(),
});

export interface Approval {
  id: string;
  workflowRunId: string | null;
  stepRunId: string | null;
  status: z.infer<typeof approvalStatusSchema>;
  title: string;
  description: string;
  requestedBy: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  expiresAt: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface ApprovalEvent {
  id: string;
  approvalId: string;
  eventType: 'requested' | 'approved' | 'rejected';
  actorUserId: string | null;
  note: string | null;
  createdAt: string;
}

export type ApprovalStatus = z.infer<typeof approvalStatusSchema>;
export type ApprovalDecision = z.infer<typeof approvalDecisionSchema>;
export type DecideApprovalInput = z.infer<typeof decideApprovalSchema>;
export type ApprovalListQuery = z.infer<typeof approvalListQuerySchema>;