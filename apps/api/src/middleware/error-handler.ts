import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, validationError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

interface DatabaseError extends Error {
  code?: string;
  constraint?: string;
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'NOT_FOUND', `No route matches ${req.method} ${req.path}.`));
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  let normalized: AppError;

  if (error instanceof AppError) {
    normalized = error;
  } else if (error instanceof ZodError) {
    normalized = validationError(error);
  } else if (isDatabaseError(error) && error.code === '23505') {
    normalized = new AppError(409, 'CONFLICT', 'A record with those values already exists.', {
      details: { constraint: error.constraint },
    });
  } else if (isDatabaseError(error) && error.code === '23503') {
    normalized = new AppError(409, 'REFERENCE_CONFLICT', 'A referenced record does not exist.', {
      details: { constraint: error.constraint },
    });
  } else if (isDatabaseError(error) && error.code === '22P02') {
    normalized = new AppError(
      400,
      'INVALID_IDENTIFIER',
      'An identifier in the request is invalid.',
    );
  } else {
    normalized = new AppError(500, 'INTERNAL_ERROR', (error as Error)?.message ?? 'An unexpected error occurred.', {
      expose: true,
    });
    logger.error({ err: error, requestId: req.requestId }, 'Unhandled request error');
  }

  if (normalized.status >= 500) {
    logger.error(
      { err: error, requestId: req.requestId, path: req.path, method: req.method },
      'Request failed',
    );
  }

  res.status(normalized.status).json({
    error: {
      code: normalized.code,
      message: normalized.message,
      ...(normalized.details === undefined ? {} : { details: normalized.details }),
      requestId: req.requestId,
    },
  });
}

function isDatabaseError(error: unknown): error is DatabaseError {
  return error instanceof Error && typeof (error as DatabaseError).code === 'string';
}
