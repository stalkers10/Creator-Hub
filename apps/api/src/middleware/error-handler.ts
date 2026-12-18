import type { ErrorRequestHandler } from 'express';
import type { ApiErrorBody } from '@content-platform/shared';
import { ZodError } from 'zod';

import { AppError } from '../lib/errors';
import { isUniqueViolation } from '../lib/db-errors';
import { logger } from '../lib/logger';

const DATABASE_SQLSTATE_PREFIXES = /^(08|28|3D|42|53|57|58|XX)/;
const DATABASE_CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EPIPE',
]);

/** Drizzle wraps some PostgreSQL failures in a DrizzleQueryError with the driver
 * error on `cause`; inspect that chain so reads and writes get the same response. */
export function getDatabaseErrorCode(error: unknown): string | undefined {
  let current = error;
  const seen = new Set<object>();
  for (
    let depth = 0;
    depth < 5 && current && typeof current === 'object' && !seen.has(current);
    depth += 1
  ) {
    seen.add(current);
    const candidate = current as { code?: unknown; cause?: unknown };
    if (
      typeof candidate.code === 'string' &&
      (DATABASE_SQLSTATE_PREFIXES.test(candidate.code) ||
        DATABASE_CONNECTION_CODES.has(candidate.code))
    ) {
      return candidate.code;
    }
    current = candidate.cause;
  }
  return undefined;
}

/** Turns every error into the JSON shape described by ApiErrorBody. Must be registered last. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    const body: ApiErrorBody = {
      error: { code: err.code, message: err.message, details: err.details },
    };
    res.status(err.status).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const body: ApiErrorBody = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: err.flatten().fieldErrors,
      },
    };
    res.status(400).json(body);
    return;
  }

  if (isUniqueViolation(err)) {
    res
      .status(409)
      .json({ error: { code: 'CONFLICT', message: 'That username is already in use.' } });
    return;
  }

  if ((err as { type?: string } | null)?.type === 'entity.parse.failed') {
    const body: ApiErrorBody = { error: { code: 'BAD_REQUEST', message: 'Invalid JSON body' } };
    res.status(400).json(body);
    return;
  }

  const databaseCode = getDatabaseErrorCode(err);
  if (databaseCode) {
    // Do not log the raw Drizzle error: it can contain SQL and bound user data.
    logger.error({ databaseCode }, 'Database request failed');
    const body: ApiErrorBody = {
      error: {
        code: 'DATABASE_ERROR',
        message: 'Account services are temporarily unavailable. Please try again later.',
      },
    };
    res.status(503).json(body);
    return;
  }

  logger.error({ err }, 'Unhandled error');
  const body: ApiErrorBody = {
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
  };
  res.status(500).json(body);
};
