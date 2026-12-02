import type { NextFunction, Request, Response } from 'express';
import type { ApiKeyScope } from '@agentsphere/contracts';
import { readAccessToken } from '../lib/cookies.js';
import { unauthorized, AppError } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { query } from '../db/client.js';
import { resolveApiKey } from '../modules/apikeys/api-key.service.js';

// authenticateAny accepts either an interactive session (httpOnly cookie or JWT
// bearer) or a scoped API key presented as `Authorization: Bearer ask_...`.
// API keys resolve to an operator-level principal whose permissions are further
// constrained by the scopes attached to the key.
export async function authenticateAny(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = readAccessToken(req);

  if (token && token.startsWith('ask_')) {
    try {
      const principal = await resolveApiKey({ query } as never, token);
      if (!principal) {
        next(unauthorized('The API key is invalid, revoked or expired.'));
        return;
      }
      req.auth = {
        userId: principal.userId ?? '',
        organizationId: principal.organizationId,
        role: 'operator',
        platformAdmin: false,
        scopes: principal.scopes,
        apiKeyId: principal.apiKeyId,
        authMethod: 'api_key',
      };
      next();
      return;
    } catch (error) {
      next(error);
      return;
    }
  }

  if (!token) {
    next(unauthorized());
    return;
  }

  try {
    const claims = verifyAccessToken(token);
    req.auth = {
      userId: claims.sub,
      organizationId: claims.org,
      role: claims.role,
      platformAdmin: claims.platformAdmin,
      authMethod: 'session',
    };
    next();
  } catch (error) {
    next(error);
  }
}

// requireScope enforces an API-key scope. Session principals are unrestricted by
// scopes (their permissions come from the membership role).
export function requireScope(...scopes: ApiKeyScope[]) {
  const required = new Set(scopes);
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(unauthorized());
      return;
    }
    if (req.auth.authMethod !== 'api_key') {
      next();
      return;
    }
    const granted = new Set(req.auth.scopes ?? []);
    const missing = [...required].filter((scope) => !granted.has(scope));
    if (missing.length > 0) {
      next(
        new AppError(403, 'FORBIDDEN', 'This API key is missing a required scope.', {
          details: { missing },
        }),
      );
      return;
    }
    next();
  };
}