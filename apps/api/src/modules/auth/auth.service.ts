import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { AuthResponse } from '@content-platform/shared';

import { db } from '../../db';
import { creatorProfiles, passwordResetTokens, users } from '../../db/schema';
import { isUniqueViolation } from '../../lib/db-errors';
import { EmailDeliveryError, sendPasswordResetEmail } from '../../lib/email.service';
import { AppError, conflict, forbidden, unauthorized } from '../../lib/errors';
import { signToken } from '../../lib/jwt';
import { logger } from '../../lib/logger';
import { hashPassword, verifyPassword } from '../../lib/password';
import { toPublicUser } from '../users/users.service';
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from './auth.schemas';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** FR1 + FR6: create the account; the password is stored as a salted hash only. */
export async function register(input: RegisterInput): Promise<AuthResponse> {
  const passwordHash = await hashPassword(input.password);

  try {
    const created = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          name: input.name,
          email: input.email,
          passwordHash,
          role: input.role,
        })
        .returning();
      if (!user) throw new Error('Insert returned no row');
      if (input.role === 'creator') {
        await tx.insert(creatorProfiles).values({ userId: user.id, displayName: user.name });
      }
      return user;
    });

    return { token: signToken(created), user: toPublicUser(created, input.role === 'creator') };
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('An account with this email already exists');
    throw error;
  }
}

// ---------------------------------------------------------------------------
// FR2: Login
// ---------------------------------------------------------------------------

/** FR2: check the credentials and return a token. */
export async function login(input: LoginInput): Promise<AuthResponse> {
  const rows = await db
    .select({ user: users })
    .from(users)
    .leftJoin(creatorProfiles, eq(creatorProfiles.userId, users.id))
    .where(eq(users.email, input.email))
    .limit(1);

  const row = rows[0];
  // Same error for unknown email and wrong password: do not reveal which accounts exist.
  const valid = row ? await verifyPassword(input.password, row.user.passwordHash) : false;
  if (!row || !valid) throw unauthorized('Invalid email or password');
  if (row.user.status !== 'active') throw forbidden('This account is suspended');

  return { token: signToken(row.user), user: toPublicUser(row.user, row.user.role === 'creator') };
}

/** Always returns normally for an unknown email, preserving a generic public response. */
export async function requestPasswordReset(input: ForgotPasswordInput): Promise<void> {
  const [user] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);
  if (!user) return;

  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  await db
    .insert(passwordResetTokens)
    .values({
      userId: user.id,
      tokenHash: hashResetToken(token),
      expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: passwordResetTokens.userId,
      set: {
        tokenHash: hashResetToken(token),
        expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
        usedAt: null,
        createdAt: now,
      },
    });

  try {
    await sendPasswordResetEmail(user.email, token);
  } catch (error) {
    // Do not log the recipient, reset URL, or raw token. Public response remains generic.
    logger.warn(
      {
        provider: 'brevo',
        reason: error instanceof EmailDeliveryError ? error.reason : 'delivery_failed',
      },
      'Password reset email was not delivered',
    );
  }
}

/** Atomically consumes a single-use token and updates the account password. */
export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  const tokenHash = hashResetToken(input.token);
  const now = new Date();
  const [candidate] = await db
    .select({ userId: passwordResetTokens.userId })
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, now),
      ),
    )
    .limit(1);
  if (!candidate) {
    throw new AppError(
      400,
      'INVALID_RESET_TOKEN',
      'This reset link is invalid or expired. Request a new one.',
    );
  }
  const passwordHash = await hashPassword(input.password);

  await db.transaction(async (tx) => {
    const [reset] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now),
        ),
      )
      .returning({ userId: passwordResetTokens.userId });

    if (!reset) {
      throw new AppError(
        400,
        'INVALID_RESET_TOKEN',
        'This reset link is invalid or expired. Request a new one.',
      );
    }

    await tx.update(users).set({ passwordHash }).where(eq(users.id, reset.userId));
    // user_id is unique in this table; marking the token used prevents reuse.
    await tx
      .delete(passwordResetTokens)
      .where(and(eq(passwordResetTokens.userId, reset.userId), isNull(passwordResetTokens.usedAt)));
  });
}
