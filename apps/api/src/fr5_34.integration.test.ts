import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from './app';
import { env } from './config/env';
import { db } from './db';
import {
  creatorProfiles,
  notifications,
  payments,
  posts,
  subscriptionPlans,
  subscriptions,
  users,
} from './db/schema';
import { runSubscriptionExpiryJob } from './jobs/subscription-expiry.job';
import { verifyWebhookSignature } from './lib/campay';
import { signToken } from './lib/jwt';
import { handleCampayWebhook } from './modules/subscriptions/subscriptions.service';
import { creatorModeSchema } from './modules/users/users.schemas';

const describeWithDatabase = process.env.RUN_PROFILE_DB_TESTS === 'true' ? describe : describe.skip;
const app = createApp();

describe('FR5 / FR31 request validation and webhook signature checks', () => {
  it('validates creator-mode toggle payloads', () => {
    expect(creatorModeSchema.safeParse({ enable: true, displayName: 'New Creator' }).success).toBe(
      true,
    );
    expect(creatorModeSchema.safeParse({ enable: false }).success).toBe(true);
    expect(creatorModeSchema.safeParse({ enable: 'yes' }).success).toBe(false);
  });

  it('rejects missing or invalid Campay webhook signatures when key is configured', () => {
    const previousKey = env.CAMPAY_WEBHOOK_KEY;
    env.CAMPAY_WEBHOOK_KEY = 'test-webhook-secret';
    try {
      expect(verifyWebhookSignature(undefined)).toBe(false);
      expect(verifyWebhookSignature('not-a-jwt')).toBe(false);
      const validJwt = jwt.sign({ reference: 'ref-1' }, 'test-webhook-secret', {
        algorithm: 'HS256',
      });
      expect(verifyWebhookSignature(validJwt)).toBe(true);
    } finally {
      env.CAMPAY_WEBHOOK_KEY = previousKey;
    }
  });
});

describeWithDatabase('FR5, FR12, FR22, FR26, FR30–FR34 database integration', () => {
  const subscriberId = randomUUID();
  const creatorUserId = randomUUID();
  const adminId = randomUUID();
  const subscriberToken = signToken({ id: subscriberId, role: 'subscriber' });
  const creatorToken = signToken({ id: creatorUserId, role: 'creator' });
  const adminToken = signToken({ id: adminId, role: 'admin' });
  let creatorProfileId = '';
  let planId = '';
  let postId = '';

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash('Test-password-2026', 4);
    await db.insert(users).values([
      {
        id: subscriberId,
        name: 'Sub Mode User',
        email: `fr-sub-${subscriberId}@example.com`,
        role: 'subscriber',
        passwordHash,
      },
      {
        id: creatorUserId,
        name: 'Dash Creator',
        email: `fr-creator-${creatorUserId}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: adminId,
        name: 'FR Admin',
        email: `fr-admin-${adminId}@example.com`,
        role: 'admin',
        isAdmin: true,
        passwordHash,
      },
    ]);

    const [profile] = await db
      .insert(creatorProfiles)
      .values({
        userId: creatorUserId,
        displayName: 'Dash Creator',
        approvalStatus: 'approved',
      })
      .returning({ id: creatorProfiles.id });
    creatorProfileId = profile!.id;

    const [plan] = await db
      .insert(subscriptionPlans)
      .values({
        creatorId: creatorProfileId,
        name: 'Gold Tier',
        price: 2000,
        priceXaf: 2000,
        currency: 'XAF',
        billingInterval: 'monthly',
        durationDays: 30,
        benefits: ['Full feed'],
        isActive: true,
      })
      .returning({ id: subscriptionPlans.id });
    planId = plan!.id;

    const [post] = await db
      .insert(posts)
      .values({
        creatorId: creatorProfileId,
        type: 'text',
        caption: 'Intro',
        textContent: 'Dashboard analytics post',
        isPremium: false,
        moderationStatus: 'visible',
      })
      .returning({ id: posts.id });
    postId = post!.id;
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.id, subscriberId));
    await db.delete(users).where(eq(users.id, creatorUserId));
    await db.delete(users).where(eq(users.id, adminId));
  });

  it('FR5: toggles creator mode on and off for non-admin accounts and rejects invalid states', async () => {
    const adminAttempt = await request(app)
      .patch('/users/me/creator-mode')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enable: true });
    expect(adminAttempt.status).toBe(403);

    const disableBeforeEnable = await request(app)
      .patch('/users/me/creator-mode')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ enable: false });
    expect(disableBeforeEnable.status).toBe(409);

    const enabled = await request(app)
      .patch('/users/me/creator-mode')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ enable: true, displayName: 'Sub Now Creates' });
    expect(enabled.status).toBe(200);
    expect(enabled.body.user.role).toBe('creator');
    expect(enabled.body.user.isCreator).toBe(true);
    expect(typeof enabled.body.token).toBe('string');

    const doubleEnable = await request(app)
      .patch('/users/me/creator-mode')
      .set('Authorization', `Bearer ${enabled.body.token}`)
      .send({ enable: true });
    expect(doubleEnable.status).toBe(409);

    const disabled = await request(app)
      .patch('/users/me/creator-mode')
      .set('Authorization', `Bearer ${enabled.body.token}`)
      .send({ enable: false });
    expect(disabled.status).toBe(200);
    expect(disabled.body.user.role).toBe('subscriber');
    expect(disabled.body.user.isCreator).toBe(false);

    // Spec-aligned PUT /users/me alias works identically to PATCH /users/me.
    const putProfile = await request(app)
      .put('/users/me')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ bio: 'Updated via PUT' });
    expect(putProfile.status).toBe(200);
    expect(putProfile.body.user.bio).toBe('Updated via PUT');

    // Legacy POST /media/signature route is no longer a 501 stub.
    const legacySig = await request(app)
      .post('/media/signature')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ mediaType: 'image' });
    expect(legacySig.status).not.toBe(501);
  });

  it('FR12: tracks post views for non-owners and returns creator dashboard stats', async () => {
    const denied = await request(app)
      .get('/creators/me/dashboard')
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(denied.status).toBe(403);

    // Owner view should not inflate viewCount.
    const ownerView = await request(app)
      .get(`/posts/${postId}`)
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(ownerView.status).toBe(200);
    expect(ownerView.body.post.viewCount).toBe(0);

    // Visitor/subscriber view increments viewCount.
    const viewer1 = await request(app).get(`/posts/${postId}`);
    expect(viewer1.status).toBe(200);
    expect(viewer1.body.post.viewCount).toBe(1);

    const viewer2 = await request(app)
      .get(`/posts/${postId}`)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(viewer2.status).toBe(200);
    expect(viewer2.body.post.viewCount).toBe(2);

    const dashboard = await request(app)
      .get('/creators/me/dashboard')
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.dashboard).toMatchObject({
      creatorId: creatorProfileId,
      publishedPostCount: 1,
      totalViews: 2,
      totalLikes: 0,
      totalComments: 0,
      followerCount: 0,
    });
    expect(dashboard.body.dashboard.posts[0]).toMatchObject({ id: postId, viewCount: 2 });
  });

  it('FR22, FR26, FR31–FR34: lists active plans, verifies webhook once with amount guard, returns payment history, and creates idempotent expiry notifications', async () => {
    const plansRes = await request(app).get('/plans');
    expect(plansRes.status).toBe(200);
    expect(plansRes.body.plans.some((p: { id: string }) => p.id === planId)).toBe(true);

    const subRes = await request(app)
      .post('/subscriptions')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ planId });
    expect(subRes.status).toBe(202);
    const subscriptionId = subRes.body.subscription.id as string;

    const providerRef = `campay-ref-${randomUUID()}`;
    await db.insert(payments).values({
      subscriptionId,
      amount: 2000,
      currency: 'XAF',
      operator: 'mtn',
      phoneNumber: '677111222',
      providerReference: providerRef,
      idempotencyKey: randomUUID(),
      isRenewal: false,
      status: 'pending',
    });

    // Reject tampered amount from provider response.
    await expect(
      handleCampayWebhook(providerRef, async () => ({
        reference: providerRef,
        status: 'SUCCESSFUL',
        amount: 100,
        currency: 'XAF',
        operator: 'mtn',
      })),
    ).rejects.toThrow(/amount or currency/i);

    // Process legitimate confirmation once.
    const first = await handleCampayWebhook(providerRef, async () => ({
      reference: providerRef,
      status: 'SUCCESSFUL',
      amount: 2000,
      currency: 'XAF',
      operator: 'mtn',
    }));
    expect(first).toEqual({ processed: true, status: 'success' });

    // FR34: duplicate callback is a no-op.
    const duplicate = await handleCampayWebhook(providerRef, async () => ({
      reference: providerRef,
      status: 'SUCCESSFUL',
      amount: 2000,
      currency: 'XAF',
      operator: 'mtn',
    }));
    expect(duplicate).toEqual({ processed: false, status: 'success' });

    // FR33: payment history.
    const history = await request(app)
      .get('/payments/me')
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(history.status).toBe(200);
    expect(history.body.payments).toHaveLength(1);
    expect(history.body.payments[0]).toMatchObject({
      subscriptionId,
      providerReference: providerRef,
      amount: 2000,
      currency: 'XAF',
      status: 'success',
      planName: 'Gold Tier',
    });

    // FR26: expiry reminder (within 3 days) and idempotency when job runs twice.
    const twoDaysOut = new Date(Date.now() + 2 * 86_400_000);
    await db
      .update(subscriptions)
      .set({ endDate: twoDaysOut })
      .where(eq(subscriptions.id, subscriptionId));

    const jobRun1 = await runSubscriptionExpiryJob(new Date());
    expect(jobRun1.reminderCount).toBeGreaterThanOrEqual(1);
    const remindersAfterFirst = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, subscriberId));
    expect(remindersAfterFirst.filter((n) => n.type === 'subscription_reminder')).toHaveLength(1);

    const jobRun2 = await runSubscriptionExpiryJob(new Date());
    expect(jobRun2.reminderCount).toBe(0);
    const remindersAfterSecond = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, subscriberId));
    expect(remindersAfterSecond.filter((n) => n.type === 'subscription_reminder')).toHaveLength(1);

    // Spec-aligned POST /subscriptions/:id/cancel alias works identically to PATCH.
    const postCancel = await request(app)
      .post(`/subscriptions/${subscriptionId}/cancel`)
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({});
    expect(postCancel.status).toBe(200);
    expect(postCancel.body.subscription.cancelAtPeriodEnd).toBe(true);

    // FR26: expiration creates subscription_expired notification.
    await db
      .update(subscriptions)
      .set({ endDate: new Date(Date.now() - 1000) })
      .where(eq(subscriptions.id, subscriptionId));
    const jobRun3 = await runSubscriptionExpiryJob(new Date());
    expect(jobRun3.expiredCount).toBeGreaterThanOrEqual(1);

    const notifList = await request(app)
      .get('/notifications')
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(notifList.status).toBe(200);
    const types = notifList.body.notifications.map((n: { type: string }) => n.type);
    expect(types).toContain('payment_result');
    expect(types).toContain('subscription_reminder');
    expect(types).toContain('subscription_expired');

    const firstNotifId = notifList.body.notifications[0].id as string;
    const markRead = await request(app)
      .patch(`/notifications/${firstNotifId}/read`)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(markRead.status).toBe(204);

    const [readRow] = await db
      .select({ isRead: notifications.isRead })
      .from(notifications)
      .where(eq(notifications.id, firstNotifId));
    expect(readRow?.isRead).toBe(true);
  });
});
