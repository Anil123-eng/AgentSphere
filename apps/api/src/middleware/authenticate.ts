import type { NextFunction, Request, Response } from 'express';
import type { MembershipRole } from '@agentsphere/contracts';
import { readAccessToken } from '../lib/cookies.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/jwt.js';

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const token = readAccessToken(req);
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
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRoles(...roles: MembershipRole[]) {
  const allowed = new Set(roles);
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(unauthorized());
      return;
    }
    if (!allowed.has(req.auth.role) && !req.auth.platformAdmin) {
      next(forbidden('Your role does not allow this operation.'));
      return;
    }
    next();
  };
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth?.platformAdmin) {
    next(forbidden('Platform administrator access is required.'));
    return;
  }
  next();
}
