import { z } from 'zod';
import { membershipRoleSchema, uuidSchema } from './common.js';

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
  })
  .strict();

export const memberListQuerySchema = z.object({
  role: membershipRoleSchema.optional(),
});

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt: string;
  updatedAt: string;
}

export interface Member {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: z.infer<typeof membershipRoleSchema>;
  joinedAt: string;
}

export interface PlatformOrganization extends Organization {
  memberCount: number;
  agentCount: number;
  createdAt: string;
  updatedAt: string;
}

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: z.enum(['builder', 'operator', 'auditor']),
});

export const memberIdSchema = z.object({
  memberId: uuidSchema,
});

export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
