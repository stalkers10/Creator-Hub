import type { RequestHandler } from 'express';

import { forbidden, unauthorized } from '../lib/errors';
import { currentUser } from '../lib/session';
import { verifyToken } from '../lib/jwt';

function readBearerToken(header: string | undefined): string | null {
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim() || null;
}

/** Requires a valid token. Sets req.user. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = readBearerToken(req.header('authorization'));
  const payload = token ? verifyToken(token) : null;
  if (!payload) return next(unauthorized());
  req.user = await currentUser(payload.sub);
  next();
};

/** Sets req.user when a valid token is sent, but lets visitors through. */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const token = readBearerToken(req.header('authorization'));
  const payload = token ? verifyToken(token) : null;
  if (payload) req.user = await currentUser(payload.sub);
  next();
};

/** Use after requireAuth. */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'admin') return next(forbidden('Administrator access required'));
  next();
};

export function requireRole(role: 'subscriber' | 'creator' | 'admin'): RequestHandler {
  return (req, _res, next) => {
    if (req.user?.role !== role) return next(forbidden(`${role} access required`));
    next();
  };
}
