import bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const capturedEmailTokens = vi.hoisted(() => ({ values: [] as string[] }));
vi.mock('../../lib/email.service', () => ({
  sendPasswordResetEmail: vi.fn(async (_email: string, token: string) => {
    capturedEmailTokens.values.push(token);
  }),
}));

import { createApp } from '../../app';
import { db } from '../../db';
import { passwordResetTokens, users } from '../../db/schema';
import { eq } from 'drizzle-orm';

const describeWithDatabase =
  process.env.RUN_PASSWORD_RESET_DB_TESTS === 'true' ? describe : describe.skip;
const app = createApp();
const originalPassword = 'Old-password-for-reset-test';
const newPassword = 'New-password-for-reset-test';
const userId = randomUUID();
const email = `password-reset-${userId}@example.com`;
let registeredUserId: string | undefined;

describeWithDatabase('password reset database integration', () => {
  beforeAll(async () => {
    await db.insert(users).values({
      id: userId,
      name: 'Password Reset Test',
      email,
      passwordHash: await bcrypt.hash(originalPassword, 4),
      role: 'subscriber',
    });
  });

  afterAll(async () => {
    if (registeredUserId) await db.delete(users).where(eq(users.id, registeredUserId));
    await db.delete(users).where(eq(users.id, userId));
  });

  it('returns the same success response for registered and unknown email and replaces the outstanding token', async () => {
    capturedEmailTokens.values.length = 0;
    const known = await request(app).post('/auth/forgot-password').send({ email });
    const unknown = await request(app)
      .post('/auth/forgot-password')
      .send({ email: `unknown-${userId}@example.com` });

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
    expect(capturedEmailTokens.values).toHaveLength(1);

    const firstHash = createHash('sha256').update(capturedEmailTokens.values[0]!).digest('hex');
    const [firstRecord] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, userId));
    expect(firstRecord?.tokenHash).toBe(firstHash);
    expect(firstRecord?.tokenHash).not.toBe(capturedEmailTokens.values[0]);
    expect(firstRecord?.expiresAt.getTime()).toBeGreaterThan(Date.now());

    const firstToken = capturedEmailTokens.values[0];
    await request(app).post('/auth/forgot-password').send({ email });
    expect(capturedEmailTokens.values).toHaveLength(2);
    const [replacement] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, userId));
    expect(replacement?.tokenHash).not.toBe(firstHash);
    expect(replacement?.tokenHash).not.toBe(createHash('sha256').update(firstToken!).digest('hex'));
  });

  it('rejects invalid and expired tokens, consumes a valid token once, and authenticates with only the new password', async () => {
    const invalid = await request(app)
      .post('/auth/reset-password')
      .send({ token: 'x'.repeat(43), password: newPassword });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('INVALID_RESET_TOKEN');

    const expiredToken = capturedEmailTokens.values.at(-1)!;
    await db
      .update(passwordResetTokens)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(passwordResetTokens.userId, userId));
    const expired = await request(app)
      .post('/auth/reset-password')
      .send({ token: expiredToken, password: newPassword });
    expect(expired.status).toBe(400);
    expect(expired.body.error.code).toBe('INVALID_RESET_TOKEN');

    capturedEmailTokens.values.length = 0;
    await request(app).post('/auth/forgot-password').send({ email });
    const validToken = capturedEmailTokens.values.at(-1)!;
    const reset = await request(app)
      .post('/auth/reset-password')
      .send({ token: validToken, password: newPassword });
    expect(reset.status).toBe(200);

    const reused = await request(app)
      .post('/auth/reset-password')
      .send({ token: validToken, password: originalPassword });
    expect(reused.status).toBe(400);
    expect(reused.body.error.code).toBe('INVALID_RESET_TOKEN');

    const newLogin = await request(app).post('/auth/login').send({ email, password: newPassword });
    const oldLogin = await request(app)
      .post('/auth/login')
      .send({ email, password: originalPassword });
    expect(newLogin.status).toBe(200);
    expect(oldLogin.status).toBe(401);
  });

  it('keeps public registration working', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        name: 'Registration Test',
        email: `registration-${userId}@example.com`,
        password: 'Registration-password-2026',
        role: 'subscriber',
      });
    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe('subscriber');
    expect(response.body.user).not.toHaveProperty('passwordHash');
    registeredUserId = response.body.user.id as string;
  });
});
