import type { ZodError } from 'zod';

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly expose: boolean;

  constructor(
    status: number,
    code: string,
    message: string,
    options: { details?: unknown; expose?: boolean; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.expose = options.expose ?? status < 500;
  }
}

export function validationError(error: ZodError): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'The request contains invalid data.', {
    details: error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    })),
  });
}

export function unauthorized(message = 'Authentication is required.'): AppError {
  return new AppError(401, 'UNAUTHORIZED', message);
}

export function forbidden(
  message = 'You do not have permission to perform this action.',
): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

export function notFound(message = 'The requested resource was not found.'): AppError {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflict(message = 'The resource already exists.'): AppError {
  return new AppError(409, 'CONFLICT', message);
}
