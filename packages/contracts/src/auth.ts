import { z } from 'zod';
import { membershipRoleSchema, uuidSchema } from './common.js';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter (A-Z)')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter (a-z)')
  .regex(/[0-9]/, 'Password must contain at least one numeric digit (0-9)')
  .regex(
    /[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/,
    'Password must contain at least one special character',
  );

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

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: passwordSchema,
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
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
