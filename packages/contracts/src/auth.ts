import { z } from 'zod';
import { membershipRoleSchema, uuidSchema } from './common.js';

export const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .pipe(z.email('Enter a valid email address'));

export const organizationSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Slug must be at least 3 characters')
  .max(48, 'Slug must be at most 48 characters')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(2).max(80),
  organizationName: z.string().trim().min(2).max(120),
  organizationSlug: organizationSlugSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
  organizationSlug: organizationSlugSchema.optional(),
});

export const switchOrganizationSchema = z.object({
  organizationId: uuidSchema,
});

export interface SessionOrganization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  role: z.infer<typeof membershipRoleSchema>;
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  platformAdmin: boolean;
}

export interface SessionPayload {
  user: SessionUser;
  organization: SessionOrganization;
  memberships: SessionOrganization[];
}

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SwitchOrganizationInput = z.infer<typeof switchOrganizationSchema>;
