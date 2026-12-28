import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { it, expect, vi } from 'vitest';
import { createApp } from '../../app';
import { db } from '../../db';
import { users } from '../../db/schema';
import { signToken } from '../../lib/jwt';
import { sendVerificationEmail } from '../../lib/email.service';
vi.mock('../../lib/email.service', () => ({ sendVerificationEmail: vi.fn() }));
it.runIf(process.env.RUN_PROFILE_DB_TESTS === 'true')(
  'binds codes to the signed-in address and throttles retries',
  async () => {
    const id = randomUUID(),
      email = id + '@example.org';
    const app = request(createApp()),
      auth = { Authorization: 'Bearer ' + signToken({ id, role: 'subscriber' }) };
    const url = '/auth/verification';
    await db.insert(users).values({ id, email, name: 'Tester', passwordHash: 'unused' });
    try {
      await app.post(url + '/send').expect(401);
      vi.mocked(sendVerificationEmail).mockRejectedValueOnce(new Error('offline'));
      await app
        .post(url + '/send')
        .set(auth)
        .expect(503);
      await app
        .post(url + '/send')
        .set(auth)
        .expect(200);
      const [to, code] = vi.mocked(sendVerificationEmail).mock.calls.at(-1)!;
      expect(to).toBe(email);
      await app
        .post(url + '/send')
        .set(auth)
        .expect(429);
      await app
        .post(url + '/confirm')
        .set(auth)
        .send({ code: code === '000000' ? '111111' : '000000' })
        .expect(400);
      await app
        .post(url + '/confirm')
        .set(auth)
        .send({ code })
        .expect(200);
      await app.get(url).set(auth).expect(200, { verified: true });
    } finally {
      await db.delete(users).where(eq(users.id, id));
    }
  },
);
