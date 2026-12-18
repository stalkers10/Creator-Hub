import { describe, expect, it } from 'vitest';

import { signToken, verifyToken } from '../../lib/jwt';
import { toPublicUser } from '../users/users.service';
import type { User } from '../../db/schema';
import { forgotPasswordSchema, resetPasswordSchema } from './auth.schemas';

describe('authentication tokens', () => {
  it('carries the account role and subject identifier', () => {
    const token = signToken({ id: 'user-123', role: 'creator' });
    expect(verifyToken(token)).toEqual({ sub: 'user-123', role: 'creator' });
  });

  it('does not treat a subscriber token as an administrator token', () => {
    const token = signToken({ id: 'user-123', role: 'subscriber' });
    expect(verifyToken(token)?.role).toBe('subscriber');
  });

  it('serializes only public user fields', () => {
    const user: User = {
      id: 'user-123',
      name: 'Creator',
      email: 'creator@example.com',
      passwordHash: 'secret-hash',
      role: 'creator',
      status: 'active',
      bio: null,
      profilePicture: null,
      username: null,
      isAdmin: false,
      createdAt: new Date(),
    };
    const publicUser = toPublicUser(user, true);
    expect(publicUser).toMatchObject({ id: user.id, role: 'creator', isCreator: true });
    expect(publicUser).not.toHaveProperty('passwordHash');
    expect(publicUser).not.toHaveProperty('isAdmin', true);
  });
});

describe('password reset validation', () => {
  it('normalizes a valid forgot-password email', () => {
    expect(forgotPasswordSchema.parse({ email: '  TEST@example.com  ' }).email).toBe(
      'test@example.com',
    );
  });

  it('rejects malformed reset tokens and passwords outside the existing policy', () => {
    expect(resetPasswordSchema.safeParse({ token: 'short', password: 'password' }).success).toBe(
      false,
    );
    expect(
      resetPasswordSchema.safeParse({ token: 'a'.repeat(43), password: 'short' }).success,
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({ token: 'a'.repeat(43), password: 'a'.repeat(73) }).success,
    ).toBe(false);
  });
});
