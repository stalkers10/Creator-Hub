import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

import { createApp } from '../../app';
import { db } from '../../db';
import { creatorProfiles, subscriptionPlans, subscriptions, users } from '../../db/schema';
import { signToken } from '../../lib/jwt';
import { createPostSchema, updatePostSchema } from './posts.schemas';

const describeWithDatabase = process.env.RUN_PROFILE_DB_TESTS === 'true' ? describe : describe.skip;
const app = createApp();
const creatorUserId = randomUUID();
const otherCreatorUserId = randomUUID();
const subscriberId = randomUUID();
const creatorToken = signToken({ id: creatorUserId, role: 'creator' });
const otherCreatorToken = signToken({ id: otherCreatorUserId, role: 'creator' });
const subscriberToken = signToken({ id: subscriberId, role: 'subscriber' });
let creatorId = '';
let freePostId = '';
let premiumPostId = '';

describe('post request validation', () => {
  it('validates post shapes and supported media requirements', () => {
    expect(createPostSchema.safeParse({ type: 'text', textContent: 'A text post' }).success).toBe(
      true,
    );
    expect(createPostSchema.safeParse({ type: 'text', textContent: ' ' }).success).toBe(false);
    expect(createPostSchema.safeParse({ type: 'image', caption: 'missing upload' }).success).toBe(
      false,
    );
    expect(
      createPostSchema.safeParse({ type: 'image', mediaPublicId: 'creator_posts/id/file' }).success,
    ).toBe(true);
    expect(updatePostSchema.safeParse({ role: 'admin' }).success).toBe(false);
  });
});

describeWithDatabase('content management and protected access', () => {
  beforeAll(async () => {
    const passwordHash = await bcrypt.hash('Content-management-test-2026', 4);
    await db.insert(users).values([
      {
        id: creatorUserId,
        name: 'Post Owner',
        email: `post-owner-${creatorUserId}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: otherCreatorUserId,
        name: 'Other Owner',
        email: `other-owner-${otherCreatorUserId}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: subscriberId,
        name: 'Post Subscriber',
        email: `post-subscriber-${subscriberId}@example.com`,
        role: 'subscriber',
        passwordHash,
      },
    ]);
    const profiles = await db
      .insert(creatorProfiles)
      .values([
        { userId: creatorUserId, displayName: 'Post Owner', approvalStatus: 'approved' },
        { userId: otherCreatorUserId, displayName: 'Other Owner', approvalStatus: 'approved' },
      ])
      .returning({ id: creatorProfiles.id });
    creatorId = profiles[0]!.id;
  });

  afterAll(async () => {
    await db.delete(users).where(like(users.email, 'post-subscriber-%'));
    await db.delete(users).where(eq(users.id, creatorUserId));
    await db.delete(users).where(eq(users.id, otherCreatorUserId));
    await db.delete(users).where(like(users.email, 'post-owner-%'));
    await db.delete(users).where(like(users.email, 'other-owner-%'));
  });

  it('rejects unauthorized and non-creator publishing', async () => {
    expect(
      (await request(app).post('/posts').send({ type: 'text', textContent: 'x' })).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/posts')
          .set('Authorization', `Bearer ${subscriberToken}`)
          .send({ type: 'text', textContent: 'x' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/media/posts/signature')
          .set('Authorization', `Bearer ${subscriberToken}`)
          .send({ mediaType: 'image' })
      ).status,
    ).toBe(403);
  });

  it('publishes and edits free text posts, then enforces ownership for edits and deletion', async () => {
    const created = await request(app)
      .post('/posts')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ type: 'text', caption: 'First caption', textContent: 'Original body' });
    expect(created.status).toBe(201);
    expect(created.body.post).toMatchObject({
      type: 'text',
      caption: 'First caption',
      textContent: 'Original body',
      isPremium: false,
      moderationStatus: 'visible',
    });
    freePostId = created.body.post.id;

    const edit = await request(app)
      .patch(`/posts/${freePostId}`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ caption: 'Edited caption', textContent: 'Edited body' });
    expect(edit.status).toBe(200);
    expect(edit.body.post).toMatchObject({ caption: 'Edited caption', textContent: 'Edited body' });

    expect(
      (
        await request(app)
          .patch(`/posts/${freePostId}`)
          .set('Authorization', `Bearer ${otherCreatorToken}`)
          .send({ caption: 'Hijack' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/posts/${freePostId}`)
          .set('Authorization', `Bearer ${otherCreatorToken}`)
      ).status,
    ).toBe(404);
  });

  it('returns free content publicly and hides all premium content without an active creator subscription', async () => {
    const free = await request(app).get(`/posts/${freePostId}`);
    expect(free.status).toBe(200);
    expect(free.body.post).toMatchObject({ viewerHasAccess: true, textContent: 'Edited body' });

    const created = await request(app)
      .post('/posts')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        type: 'text',
        caption: 'Private caption',
        textContent: 'Members only body',
        isPremium: true,
      });
    expect(created.status).toBe(201);
    premiumPostId = created.body.post.id;

    const locked = await request(app).get(`/posts/${premiumPostId}`);
    expect(locked.status).toBe(200);
    expect(locked.body.post).toMatchObject({
      isPremium: true,
      viewerHasAccess: false,
      caption: null,
      textContent: null,
      media: [],
    });
    expect(JSON.stringify(locked.body)).not.toContain('Members only body');
    expect(JSON.stringify(locked.body)).not.toContain('Private caption');
  });

  it('grants premium data only for an active subscription tied to this creator', async () => {
    const [plan] = await db
      .insert(subscriptionPlans)
      .values({ name: 'Test plan', durationDays: 30, priceXaf: 1, creatorId })
      .returning({ id: subscriptionPlans.id });
    await db.insert(subscriptions).values({
      userId: subscriberId,
      planId: plan!.id,
      creatorId,
      status: 'active',
      startDate: new Date(Date.now() - 60_000),
      endDate: new Date(Date.now() + 60_000),
    });
    const allowed = await request(app)
      .get(`/posts/${premiumPostId}`)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(allowed.body.post).toMatchObject({
      viewerHasAccess: true,
      caption: 'Private caption',
      textContent: 'Members only body',
    });
    expect(
      (
        await request(app)
          .get(`/posts/${premiumPostId}`)
          .set('Authorization', `Bearer ${creatorToken}`)
      ).body.post.viewerHasAccess,
    ).toBe(true);
    expect(
      (
        await request(app)
          .get(`/posts/${premiumPostId}`)
          .set('Authorization', `Bearer ${otherCreatorToken}`)
      ).body.post.viewerHasAccess,
    ).toBe(false);
  });

  it('paginates owner posts and rejects invalid upload references', async () => {
    await request(app)
      .post('/posts')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ type: 'text', textContent: 'Pagination two' });
    await request(app)
      .post('/posts')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ type: 'text', textContent: 'Pagination three' });
    const first = await request(app)
      .get('/posts/me?limit=1')
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(first.status).toBe(200);
    expect(first.body.posts).toHaveLength(1);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const second = await request(app)
      .get(`/posts/me?limit=1&cursor=${encodeURIComponent(first.body.nextCursor)}`)
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(second.body.posts).toHaveLength(1);
    expect(second.body.posts[0].id).not.toBe(first.body.posts[0].id);

    const invalidMedia = await request(app)
      .post('/posts')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ type: 'image', mediaPublicId: 'not-a-valid-cloudinary-id' });
    expect(invalidMedia.status).toBe(400);
    await request(app)
      .delete(`/posts/${freePostId}`)
      .set('Authorization', `Bearer ${creatorToken}`);
    expect((await request(app).get(`/posts/${freePostId}`)).status).toBe(404);
  });
});
