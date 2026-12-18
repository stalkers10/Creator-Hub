import type { RequestHandler } from 'express';

type WindowState = { startedAt: number; count: number };

/** Per-process IP limiter. Keep reset requests bounded even when the email is unknown. */
export function createPasswordResetRateLimit(
  options: {
    windowMs?: number;
    maxRequests?: number;
    now?: () => number;
  } = {},
): RequestHandler {
  const windowMs = options.windowMs ?? 15 * 60 * 1000;
  const maxRequests = options.maxRequests ?? 5;
  const now = options.now ?? Date.now;
  const requests = new Map<string, WindowState>();

  return (req, res, next) => {
    const currentTime = now();
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    let state = requests.get(key);

    if (!state || currentTime - state.startedAt >= windowMs) {
      state = { startedAt: currentTime, count: 0 };
      requests.set(key, state);
    }

    if (requests.size > 10_000) {
      for (const [address, entry] of requests) {
        if (currentTime - entry.startedAt >= windowMs) requests.delete(address);
      }
    }

    if (state.count >= maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((state.startedAt + windowMs - currentTime) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many password reset requests. Please try again later.',
        },
      });
      return;
    }

    state.count += 1;
    next();
  };
}

export const passwordResetRateLimit = createPasswordResetRateLimit();
export const passwordResetAttemptRateLimit = createPasswordResetRateLimit({ maxRequests: 10 });
