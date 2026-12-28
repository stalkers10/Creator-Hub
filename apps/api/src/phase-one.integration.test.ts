import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { createApp } from './app';
import { db } from './db';
import {
  dailyUsage,
  users,
  creatorProfiles,
  posts,
  subscriptions,
  subscriptionPlans,
  devices,
} from './db/schema';
import { signToken } from './lib/jwt';
import {
  initiatePayment,
  type PaymentGateway,
  handleCampayWebhook,
} from './modules/subscriptions/subscriptions.service';

const api = request(createApp());
const suite = process.env.RUN_PROFILE_DB_TESTS === 'true' ? describe : describe.skip;
suite('PostgreSQL regression checks', () => {
  it('uses server time and persists the larger guest balance, including concurrent updates', async () => {
    const device = randomUUID();
    const id = randomUUID();
    const headers = { 'X-Device-Id': device };
    const token = signToken({ id, role: 'subscriber' });
    await db
      .insert(users)
      .values({ id, name: 'Viewer', email: id + '@example.invalid', passwordHash: 'unused' });
    try {
      await api.get('/feed').expect(400);
      await api.post('/devices/register').set(headers).expect(200);
      await api.get('/feed').set(headers).expect(200);
      await db
        .update(dailyUsage)
        .set({ lastHeartbeatAt: sql`now()-interval '90 seconds'` })
        .where(eq(dailyUsage.deviceId, device));
      const tick = () =>
        api
          .post('/usage/heartbeat')
          .set(headers)
          .set('Authorization', 'Bearer ' + token)
          .send({ elapsed: 1 })
          .expect(200);
      const [a, b] = await Promise.all([tick(), tick()]);
      expect(a.body.quota.remainingSeconds).toBeLessThanOrEqual(870);
      expect(b.body.quota.remainingSeconds).toBeGreaterThan(860);
      const account = await api
        .get('/usage/today')
        .set('Authorization', 'Bearer ' + token)
        .expect(200);
      expect(account.body.quota.remainingSeconds).toBeLessThanOrEqual(870);
      await db.update(dailyUsage).set({ secondsUsed: 900 }).where(eq(dailyUsage.deviceId, device));
      await api.get('/feed').set(headers).expect(402);
      await db.update(users).set({ status: 'suspended' }).where(eq(users.id, id));
      await api
        .get('/users/me')
        .set('Authorization', 'Bearer ' + token)
        .expect(403);
    } finally {
      await db.delete(devices).where(eq(devices.id, device));
      await db.delete(users).where(eq(users.id, id));
    }
  });
  it('preserves posts on role change, paginates microseconds and serializes payments', async () => {
    const owner = randomUUID(),
      member = randomUUID(),
      creatorId = randomUUID(),
      planId = randomUUID(),
      subscriptionId = randomUUID();
    const auth = { Authorization: 'Bearer ' + signToken({ id: owner, role: 'creator' }) };
    await db.insert(users).values([
      {
        id: owner,
        name: 'Owner',
        email: owner + '@example.invalid',
        role: 'creator',
        passwordHash: 'unused',
      },
      {
        id: member,
        name: 'Viewer',
        email: member + '@example.invalid',
        role: 'subscriber',
        passwordHash: 'unused',
      },
    ]);
    try {
      await db
        .insert(creatorProfiles)
        .values({
          id: creatorId,
          userId: owner,
          displayName: 'Studio',
          approvalStatus: 'approved',
        });
      await db
        .insert(posts)
        .values(
          [1, 2, 3].map((i) => ({
            creatorId,
            type: 'text' as const,
            textContent: String(i),
            createdAt: sql`timestamptz '2026-01-01 10:00:00+00' + ${i} * interval '1 microsecond'`,
          })),
        );
      const { listPosts } = await import('./modules/posts/posts.service');
      const first = await listPosts({ creatorId, limit: 1 });
      const second = await listPosts({ creatorId, limit: 2, cursor: first.nextCursor! });
      expect(second.posts.map((p) => p.textContent)).toEqual(['2', '1']);
      await db
        .insert(subscriptionPlans)
        .values({
          id: planId,
          creatorId,
          name: 'Monthly',
          price: 1000,
          priceXaf: 1000,
          durationDays: 30,
        });
      await db
        .insert(subscriptions)
        .values({ id: subscriptionId, userId: member, planId, creatorId });
      let calls = 0;
      const reference = randomUUID();
      const gateway: PaymentGateway = {
        async initiate() {
          calls++;
          return { providerReference: reference };
        },
        async verify() {
          return 'success';
        },
      };
      const input = {
        subscriptionId,
        idempotencyKey: randomUUID(),
        operator: 'mtn' as const,
        phoneNumber: '677000000',
      };
      const pay = () => initiatePayment(member, input, gateway);
      const [left, right] = await Promise.all([pay(), pay()]);
      expect(left?.id).toBe(right?.id);
      await expect(
        initiatePayment(member, { ...input, idempotencyKey: randomUUID() }, gateway),
      ).rejects.toMatchObject({ status: 409 });
      expect(calls).toBe(1);
      const verify = () =>
        handleCampayWebhook(reference, async () => ({
          reference,
          status: 'SUCCESSFUL',
          currency: 'XAF',
          amount: 1000,
          operator: 'mtn',
        }));
      const confirmations = await Promise.all([verify(), verify()]);
      expect(confirmations.filter((c) => c.processed)).toHaveLength(1);
      await api.patch('/users/me/creator-mode').set(auth).send({ enable: false }).expect(200);
      expect(await db.select().from(posts).where(eq(posts.creatorId, creatorId))).toHaveLength(3);
    } finally {
      await db.delete(users).where(eq(users.id, member));
      await db.delete(users).where(eq(users.id, owner));
    }
  });
});
