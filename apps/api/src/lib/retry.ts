/**
 * Retry helper for idempotent operations only.
 *
 * Retries on transient failures (ECONNREFUSED, ECONNRESET, ETIMEDOUT,
 * socket hang ups, and HTTP 5xx / 429 responses). Does NOT retry on
 * client errors (4xx except 429) or AppError instances with status < 500,
 * so non-idempotent actions are never retried blindly.
 *
 * Callers must ensure the wrapped function is idempotent before using this.
 *
 * @param fn - Idempotent function to retry.
 * @param options - Max attempts and base delay in ms (exponential backoff).
 * @returns The result of fn.
 * @throws The last error if all attempts fail.
 */
import { AppError } from './errors.js';

export async function retry<T>(
  fn: () => Promise<T>,
  options: { maxAttempts?: number; baseDelayMs?: number } = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 200;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      if (!isTransient(error)) {
        throw error;
      }

      if (attempt === maxAttempts) {
        throw error;
      }

      await sleep(baseDelayMs * 2 ** (attempt - 1));
    }
  }

  throw lastError;
}

function isTransient(error: unknown): boolean {
  // AppError with a client error status is never transient.
  if (error instanceof AppError || (error as { status?: number })?.status !== undefined) {
    const status = (error as { status?: number }).status;
    if (typeof status === 'number' && status < 500 && status !== 429) {
      return false;
    }
    // 5xx or 429 from AppError is transient.
    if (typeof status === 'number' && (status >= 500 || status === 429)) {
      return true;
    }
  }

  // Network-level errors are transient.
  const code = (error as { code?: string })?.code;
  if (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    code === 'EAI_AGAIN'
  ) {
    return true;
  }

  const message = (error as { message?: string })?.message ?? '';
  if (/socket hang up|connection reset|connect ECONNREFUSED/i.test(message)) {
    return true;
  }

  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { isTransient };
