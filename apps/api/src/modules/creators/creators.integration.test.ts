import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

import { createApp } from '../../app';
import { db } from '../../db';
import { creatorProfiles, users } from '../../db/schema';
import { signToken } from '../../lib/jwt';

const describeWithDatabase = process.env.RUN_PROFILE_DB_TESTS === 'true' ? describe : describe.skip;
const app = createApp();
const firstCreatorUserId = randomUUID();
const secondCreatorUserId = randomUUID();
const subscriberId = randomUUID();
const firstToken = signToken({ id: firstCreatorUserId, role: 'creator' });
const subscriberToken = signToken({ id: subscriberId, role: 'subscriber' });
let firstCreatorId = '';
let secondCreatorId = '';
let subscriberCreatorId = '';

describe('creator discovery and follows', () => {
  it('validates discovery pagination before querying the database', async () => {
    const badLimit = await request(app).get('/creators?limit=1000');
    expect(badLimit.status).toBe(400);
    const badCursor = await request(app).get('/creators?cursor=invalid');
    expect(badCursor.status).toBe(400);
    const unauthenticated = await request(app).post(`/creators/${randomUUID()}/follow`);
    expect(unauthenticated.status).toBe(401);
  });
});
describeWithDatabase('creator discovery database integration', () => {
  it('denies follow requests from an existing creator', async () => {
    const creatorAction = await request(app)
      .post(`/creators/${randomUUID()}/follow`)
      .set('Authorization', `Bearer ${firstToken}`);
    expect(creatorAction.status).toBe(403);
  });
  beforeAll(async () => {
    const passwordHash = await bcrypt.hash('Creator-discovery-test-2026', 4);
    await db.insert(users).values([
      {
        id: firstCreatorUserId,
        name: 'Discovery Painter',
        username: 'discovery_painter',
        email: `creator-one-${firstCreatorUserId}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: secondCreatorUserId,
        name: 'Discovery Baker',
        username: 'discovery_baker',
        email: `creator-two-${secondCreatorUserId}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: subscriberId,
        name: 'Discovery Subscriber',
        email: `subscriber-${subscriberId}@example.com`,
        role: 'subscriber',
        passwordHash,
      },
    ]);
    const [first, second, subscriberProfile] = await db
      .insert(creatorProfiles)
      .values([
        {
          userId: firstCreatorUserId,
          displayName: 'Painter One',
          category: 'Art',
          bio: 'Paints in Douala',
        },
        {
          userId: secondCreatorUserId,
          displayName: 'Baker Two',
          category: 'Food',
          bio: 'Makes bread',
        },
        { userId: subscriberId, displayName: 'Subscriber Profile' },
      ])
      .returning({ id: creatorProfiles.id });
    firstCreatorId = first!.id;
    secondCreatorId = second!.id;
    subscriberCreatorId = subscriberProfile!.id;
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.id, firstCreatorUserId));
    await db.delete(users).where(eq(users.id, secondCreatorUserId));
    await db.delete(users).where(eq(users.id, subscriberId));
  });

  it('searches by display name and username and filters by category', async () => {
    const byUsername = await request(app).get('/creators?search=discovery_baker');
    expect(byUsername.status).toBe(200);
    expect(byUsername.body.creators.map((row: { id: string }) => row.id)).toContain(
      secondCreatorId,
    );

    const byCategory = await request(app).get('/creators?category=Art');
    expect(byCategory.body.creators).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: firstCreatorId,
          username: 'discovery_painter',
          category: 'Art',
          bio: 'Paints in Douala',
        }),
      ]),
    );
    expect((await request(app).get('/creators/categories')).body.categories).toEqual(
      expect.arrayContaining(['Art', 'Food']),
    );
  });

  it('paginates without repeating creators and omits private fields', async () => {
    const firstPage = await request(app).get('/creators?limit=1');
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.creators).toHaveLength(1);
    expect(firstPage.body.nextCursor).toEqual(expect.any(String));
    expect(firstPage.body.creators[0]).not.toHaveProperty('email');
    const secondPage = await request(app).get(
      `/creators?limit=1&cursor=${encodeURIComponent(firstPage.body.nextCursor)}`,
    );
    expect(secondPage.body.creators).toHaveLength(1);
    expect(secondPage.body.creators[0].id).not.toBe(firstPage.body.creators[0].id);
  });

  it('toggles follow state, keeps follower counts accurate, and rejects self follows', async () => {
    const path = `/creators/${firstCreatorId}/follow`;
    const followed = await request(app)
      .post(path)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(followed.body).toEqual({ following: true, followerCount: 1 });
    const publicProfile = await request(app).get(`/creators/${firstCreatorId}`);
    expect(publicProfile.body.creator).toMatchObject({ followerCount: 1, isFollowing: false });
    expect(publicProfile.body.creator).not.toHaveProperty('email');
    const unfollowed = await request(app)
      .post(path)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(unfollowed.body).toEqual({ following: false, followerCount: 0 });

    const selfFollow = await request(app)
      .post(`/creators/${subscriberCreatorId}/follow`)
      .set('Authorization', `Bearer ${subscriberToken}`);
    expect(selfFollow.status).toBe(400);
  });
});
