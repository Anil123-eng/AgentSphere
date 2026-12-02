import { z } from 'zod';

export const uuidSchema = z.uuid();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  data: T;
  meta?: {
    requestId?: string;
    pagination?: PageMeta;
  };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
}

export type MembershipRole = 'owner' | 'builder' | 'operator' | 'auditor';

export const membershipRoleSchema = z.enum(['owner', 'builder', 'operator', 'auditor']);
