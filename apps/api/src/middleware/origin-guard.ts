import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { forbidden } from '../lib/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const allowedOrigins = new Set(config.corsOrigins);

/**
 * Cookies make browser requests ambient credentials. Reject state-changing
 * requests from an explicitly untrusted Origin. Non-browser clients without an
 * Origin header remain supported for API automation and service calls.
 */
export function originGuard(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const origin = req.get('origin');
  if (origin && !allowedOrigins.has(origin)) {
    next(forbidden('This request origin is not allowed.'));
    return;
  }

  next();
}
