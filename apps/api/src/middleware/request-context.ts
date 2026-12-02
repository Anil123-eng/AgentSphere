import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const supplied = req.get('x-request-id');
  req.requestId = supplied && VALID_REQUEST_ID.test(supplied) ? supplied : randomUUID();
  res.setHeader('x-request-id', req.requestId);
  res.setHeader('cache-control', 'no-store');
  next();
}
