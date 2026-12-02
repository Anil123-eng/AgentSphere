import type { ApiKeyScope, MembershipRole } from '@agentsphere/contracts';

export interface AuthContext {
  userId: string;
  organizationId: string;
  role: MembershipRole;
  platformAdmin: boolean;
  scopes?: ApiKeyScope[];
  apiKeyId?: string;
  authMethod?: 'session' | 'api_key';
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