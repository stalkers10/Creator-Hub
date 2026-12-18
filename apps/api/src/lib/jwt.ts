import jwt, { type SignOptions } from 'jsonwebtoken';

import { env } from '../config/env';

export interface TokenPayload {
  sub: string;
  role: 'subscriber' | 'creator' | 'admin';
}

export function signToken(user: {
  id: string;
  role: 'subscriber' | 'creator' | 'admin';
  isAdmin?: boolean;
}): string {
  const role = user.isAdmin ? 'admin' : user.role;
  return jwt.sign({ role }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

/** Returns the payload, or null if the token is invalid or expired. */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded === 'object' && typeof decoded.sub === 'string') {
      const role = decoded.role;
      if (role === 'subscriber' || role === 'creator' || role === 'admin') {
        return { sub: decoded.sub, role };
      }
      // Support existing access tokens during the seven-day transition window.
      if (typeof decoded.isAdmin === 'boolean') {
        return { sub: decoded.sub, role: decoded.isAdmin ? 'admin' : 'subscriber' };
      }
    }
    return null;
  } catch {
    return null;
  }
}
