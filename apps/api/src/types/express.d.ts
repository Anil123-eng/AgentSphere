import type { MembershipRole } from '@agentsphere/contracts';

export interface AuthContext {
  userId: string;
  organizationId: string;
  role: MembershipRole;
  platformAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
    }
  }
}

export {};
