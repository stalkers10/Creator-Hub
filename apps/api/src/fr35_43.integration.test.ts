import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from './app';
import { db } from './db';
import {
  creatorProfiles,
  payments,
  posts,
  subscriptionPlans,
  subscriptions,
  users,
} from './db/schema';
import { signToken } from './lib/jwt';

const describeWithDatabase = process.env.RUN_PROFILE_DB_TESTS === 'true' ? describe : describe.skip;
const app = createApp();

describe('FR35–FR43 auth & validation checks', () => {
  it('requires authentication on social routes', async () => {
    const id = randomUUID();
    expect((await request(app).post(`/posts/${id}/like`)).status).toBe(401);
    expect((await request(app).post(`/posts/${id}/comments`).send({ text: 'hi' })).status).toBe(
      401,
    );
    expect((await request(app).post(`/posts/${id}/save`)).status).toBe(401);
    expect((await request(app).post(`/posts/${id}/report`).send({ reason: 'spam' })).status).toBe(
      401,
    );
    expect((await request(app).get('/posts/saved')).status).toBe(401);
  });
});

describeWithDatabase('FR35–FR43 social, reporting, notifications, and admin integration', () => {
  it('denies administrative access to an existing subscriber', async () => {
    expect(
      (await request(app).get('/admin/reports').set('Authorization', `Bearer ${subscriberToken}`))
        .status,
    ).toBe(403);
    expect(
      (await request(app).get('/admin/users').set('Authorization', `Bearer ${subscriberToken}`))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/admin/transactions')
          .set('Authorization', `Bearer ${subscriberToken}`)
      ).status,
    ).toBe(403);
  });
  const creatorUserId = randomUUID();
  const subscriberId = randomUUID();
  const otherSubscriberId = randomUUID();
  const adminId = randomUUID();
  const creatorToken = signToken({ id: creatorUserId, role: 'creator' });
  const subscriberToken = signToken({ id: subscriberId, role: 'subscriber' });
  const otherSubscriberToken = signToken({ id: otherSubscriberId, role: 'subscriber' });
  const adminToken = signToken({ id: adminId, role: 'admin', isAdmin: true });

  let creatorProfileId = '';
  let freePostId = '';
  let premiumPostId = '';

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash('Social-admin-test-2026', 4);
    await db.insert(users).values([
      {
        id: creatorUserId,
        name: 'Social Creator',
        email: `soc-creator-${creatorUserId}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: subscriberId,
        name: 'Social Member',
        email: `soc-member-${subscriberId}@example.com`,
        role: 'subscriber',
        passwordHash,
      },
      {
        id: otherSubscriberId,
        name: 'Other Member',
        email: `soc-other-${otherSubscriberId}@example.com`,
        role: 'subscriber',
        passwordHash,
      },
      {
        id: adminId,
        name: 'Platform Admin',
        email: `soc-admin-${adminId}@example.com`,
        role: 'admin',
        isAdmin: true,
        passwordHash,
      },
    ]);

    const [profile] = await db
      .insert(creatorProfiles)
      .values({
        userId: creatorUserId,
        displayName: 'Social Creator',
        approvalStatus: 'approved',
      })
      .returning({ id: creatorProfiles.id });
    creatorProfileId = profile!.id;

    const insertedPosts = await db
      .insert(posts)
      .values([
        {
          creatorId: creatorProfileId,
          type: 'text',
          caption: 'Free social post',
          textContent: 'Hello everyone',
          isPremium: false,
          moderationStatus: 'visible',
        },
        {
          creatorId: creatorProfileId,
          type: 'text',
          caption: 'Members social post',
          textContent: 'Members only thoughts',
          isPremium: true,
          moderationStatus: 'visible',
        },
      ])
      .returning({ id: posts.id });
    freePostId = insertedPosts[0]!.id;
    premiumPostId = insertedPosts[1]!.id;

    const [plan] = await db
      .insert(subscriptionPlans)
      .values({
        creatorId: creatorProfileId,
        name: 'Social Tier',
        price: 1500,
        priceXaf: 1500,
        currency: 'XAF',
        billingInterval: 'monthly',
        durationDays: 30,
        benefits: ['Comments'],
        isActive: true,
      })
      .returning({ id: subscriptionPlans.id });

    const [sub] = await db
      .insert(subscriptions)
      .values({
        userId: otherSubscriberId,
        planId: plan!.id,
        creatorId: creatorProfileId,
        status: 'active',
        startDate: new Date(Date.now() - 60_000),
        endDate: new Date(Date.now() + 86_400_000),
      })
      .returning({ id: subscriptions.id });

    await db.insert(payments).values({
      subscriptionId: sub!.id,
      amount: 1500,
      currency: 'XAF',
      operator: 'orange',
      phoneNumber: '699000111',
      providerReference: `admin-tx-${randomUUID()}`,
      idempotencyKey: randomUUID(),
      status: 'success',
      confirmedAt: new Date(),
    });
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.id, otherSubscriberId));
    await db.delete(users).where(eq(users.id, subscriberId));
    await db.delete(users).where(eq(users.id, creatorUserId));
    await db.delete(users).where(eq(users.id, adminId));
  });

  it('FR35–FR39: handles likes, comments, saved posts, share links, and creator notifications', async () => {
    // Follow creates new_follower notification.
    const followRes = await request(app)
      .post(`/creators/${creatorProfileId}/follow`)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(followRes.status).toBe(200);
    expect(followRes.body).toEqual({ following: true, followerCount: 1 });

    // FR35: like and unlike.
    const liked = await request(app)
      .post(`/posts/${freePostId}/like`)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(liked.status).toBe(200);
    expect(liked.body).toEqual({ liked: true, likeCount: 1 });

    const unliked = await request(app)
      .post(`/posts/${freePostId}/like`)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(unliked.status).toBe(200);
    expect(unliked.body).toEqual({ liked: false, likeCount: 0 });

    // FR36: comment on free post + block unauthorized comment on premium post.
    const commentRes = await request(app)
      .post(`/posts/${freePostId}/comments`)
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ text: 'Great post!' });
    expect(commentRes.status).toBe(201);
    expect(commentRes.body.comment).toMatchObject({
      userName: 'Social Member',
      message: 'Great post!',
    });
    const commentId = commentRes.body.comment.id as string;

    const deniedPremiumComment = await request(app)
      .post(`/posts/${premiumPostId}/comments`)
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ text: 'Trying without sub' });
    expect(deniedPremiumComment.status).toBe(403);

    const allowedPremiumComment = await request(app)
      .post(`/posts/${premiumPostId}/comments`)
      .set('Authorization', `Bearer ${otherSubscriberToken}`)
      .send({ text: 'Happy member here' });
    expect(allowedPremiumComment.status).toBe(201);

    const inbox = await request(app)
      .get('/notifications')
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(inbox.body.notifications).toContainEqual(
      expect.objectContaining({ type: 'post_commented', postId: freePostId }),
    );
    // FR37: save post and list saved posts.
    const saved = await request(app)
      .post(`/posts/${freePostId}/save`)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ saved: true });

    const savedList = await request(app)
      .get('/posts/saved')
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(savedList.status).toBe(200);
    expect(savedList.body.posts.map((p: { id: string }) => p.id)).toEqual([freePostId]);
    expect(savedList.body.posts[0].isSaved).toBe(true);

    // FR38: share link.
    const shareRes = await request(app).get(`/posts/${freePostId}/share`);
    expect(shareRes.status).toBe(200);
    expect(shareRes.body).toEqual({
      postId: freePostId,
      url: `/posts/${freePostId}`,
      deepLink: `contentplatform://content/${freePostId}`,
    });

    // FR39: creator receives new_follower, post_liked, and post_commented notifications.
    const creatorNotifs = await request(app)
      .get('/notifications')
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(creatorNotifs.status).toBe(200);
    const notifTypes = creatorNotifs.body.notifications.map((n: { type: string }) => n.type);
    expect(notifTypes).toEqual(
      expect.arrayContaining(['new_follower', 'post_liked', 'post_commented']),
    );

    // FR40: report comment & prevent duplicate open report on same post.
    const commentReport = await request(app)
      .post('/reports')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ targetType: 'comment', targetId: commentId, reason: 'Inappropriate language' });
    expect(commentReport.status).toBe(201);
  });

  it('FR40–FR43: reports, content moderation, user suspension/ban, and admin monitoring', async () => {
    const postReport = await request(app)
      .post(`/posts/${freePostId}/report`)
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ reason: 'Violates guidelines' });
    expect(postReport.status).toBe(201);
    const reportId = postReport.body.report.id as string;

    const duplicateReport = await request(app)
      .post(`/posts/${freePostId}/report`)
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ reason: 'Duplicate report' });
    expect(duplicateReport.status).toBe(409);

    // FR41: list reports and moderate post.
    const reportsRes = await request(app)
      .get('/admin/reports?status=open&targetType=post')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reportsRes.status).toBe(200);
    expect(reportsRes.body.reports.some((r: { id: string }) => r.id === reportId)).toBe(true);

    const modRes = await request(app)
      .patch(`/admin/posts/${freePostId}/moderate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ moderationStatus: 'hidden' });
    expect(modRes.status).toBe(200);
    expect(modRes.body.post.moderationStatus).toBe('hidden');

    // Hidden post is no longer publicly visible.
    expect((await request(app).get(`/posts/${freePostId}`)).status).toBe(404);
    expect((await request(app).get(`/posts/${freePostId}/share`)).status).toBe(404);

    // Open post report was automatically resolved.
    const resolvedReports = await request(app)
      .get('/admin/reports?status=resolved&targetType=post')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(resolvedReports.body.reports.some((r: { id: string }) => r.id === reportId)).toBe(true);

    // FR42: list users, suspend/ban user, and prevent login while suspended.
    const history = await request(app)
      .get('/admin/activity')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(history.status).toBe(200);
    expect(history.body.actions).toContainEqual(
      expect.objectContaining({
        actorId: adminId,
        targetId: freePostId,
        action: expect.stringContaining('hidden'),
      }),
    );
    expect(
      (await request(app).get('/admin/activity').set('Authorization', `Bearer ${subscriberToken}`))
        .status,
    ).toBe(403);
    const usersRes = await request(app)
      .get(`/admin/users?search=${encodeURIComponent('Social Member')}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.users[0]).not.toHaveProperty('passwordHash');
    expect(usersRes.body.users.some((u: { id: string }) => u.id === subscriberId)).toBe(true);

    const suspendRes = await request(app)
      .patch(`/admin/users/${subscriberId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'suspended' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.user.status).toBe('suspended');

    const loginWhileSuspended = await request(app)
      .post('/auth/login')
      .send({
        email: `soc-member-${subscriberId}@example.com`,
        password: 'Social-admin-test-2026',
      });
    expect(loginWhileSuspended.status).toBe(403);

    // FR43: admin dashboard and transactions list.
    const dashRes = await request(app)
      .get('/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.dashboard.users.suspended).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.dashboard.posts.hidden).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.dashboard.payments.totalRevenueXaf).toBeGreaterThanOrEqual(1500);

    const txRes = await request(app)
      .get('/admin/transactions?status=success')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(txRes.status).toBe(200);
    expect(
      txRes.body.transactions.some(
        (tx: { amount: number; planName: string }) =>
          tx.amount === 1500 && tx.planName === 'Social Tier',
      ),
    ).toBe(true);
  });
});
