import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../../app';
import { db } from '../../db';
import { creatorProfiles, users } from '../../db/schema';
import { signToken } from '../../lib/jwt';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { updateProfileSchema } from './users.schemas';

const describeWithDatabase = process.env.RUN_PROFILE_DB_TESTS === 'true' ? describe : describe.skip;
const app = createApp();
const userId = randomUUID();
const publicUserId = randomUUID();
const originalPassword = 'Profile-password-test-2026';
const nextPassword = 'Changed-password-test-2026';
const token = signToken({ id: userId, role: 'creator' });
const subscriberToken = signToken({ id: publicUserId, role: 'subscriber' });

describe('profile update validation', () => {
  it('accepts normalized usernames and rejects role changes or malformed usernames', () => {
    expect(updateProfileSchema.parse({ username: '  Creator_One ' })).toEqual({
      username: 'creator_one',
    });
    expect(updateProfileSchema.safeParse({ username: 'bad name' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ role: 'admin' }).success).toBe(false);
  });
});

describeWithDatabase('user profile database integration', () => {
  beforeAll(async () => {
    await db.insert(users).values([
      {
        id: userId,
        name: 'Profile Test',
        email: `profile-${userId}@example.com`,
        role: 'creator',
        passwordHash: await bcrypt.hash(originalPassword, 4),
      },
      {
        id: publicUserId,
        name: 'Public Test',
        email: `public-${publicUserId}@example.com`,
        role: 'subscriber',
        passwordHash: await bcrypt.hash(originalPassword, 4),
        bio: 'Public biography',
      },
    ]);
    await db
      .insert(creatorProfiles)
      .values({ userId, displayName: 'Profile Test', bio: 'Creator bio', profilePicture: null });
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(users).where(eq(users.id, publicUserId));
  });

  it('returns the authenticated profile and updates only editable fields', async () => {
    const me = await request(app).get('/users/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({
      id: userId,
      role: 'creator',
      preferences: { pushNotifications: true, emailUpdates: false },
    });
    expect(me.body.user).not.toHaveProperty('passwordHash');
    expect(me.body.user).not.toHaveProperty('isAdmin');

    const updated = await request(app)
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Updated Name', bio: 'Updated bio' });
    expect(updated.status).toBe(200);
    expect(updated.body.user).toMatchObject({ name: 'Updated Name', bio: 'Updated bio' });
    const [creator] = await db
      .select()
      .from(creatorProfiles)
      .where(eq(creatorProfiles.userId, userId));
    expect(creator).toMatchObject({ displayName: 'Updated Name', bio: 'Updated bio' });
  });

  it('persists notification preferences and rejects role escalation or malformed profile requests', async () => {
    const prefs = await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ pushNotifications: false, emailUpdates: true });
    expect(prefs.status).toBe(200);
    expect(prefs.body.preferences).toEqual({ pushNotifications: false, emailUpdates: true });

    const roleChange = await request(app)
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'admin' });
    expect(roleChange.status).toBe(400);
    const emptyUpdate = await request(app)
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(emptyUpdate.status).toBe(400);
    const invalidPublicId = await request(app).get('/users/not-a-uuid');
    expect(invalidPublicId.status).toBe(400);
  });

  it('prevents subscribers from modifying creator profiles', async () => {
    const denied = await request(app)
      .put('/creators/me')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ category: 'Music' });
    expect(denied.status).toBe(403);
  });

  it('returns a public profile without private account fields and changes the password securely', async () => {
    const publicProfile = await request(app).get(`/users/${publicUserId}`);
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body.user).toMatchObject({ id: publicUserId, bio: 'Public biography' });
    expect(publicProfile.body.user).not.toHaveProperty('email');
    expect(publicProfile.body.user).not.toHaveProperty('passwordHash');

    const invalid = await request(app)
      .patch('/users/me/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'wrong', newPassword: nextPassword });
    expect(invalid.status).toBe(400);
    const changed = await request(app)
      .patch('/users/me/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: originalPassword, newPassword: nextPassword });
    expect(changed.status).toBe(204);
    const [saved] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, userId));
    expect(await bcrypt.compare(nextPassword, saved!.passwordHash)).toBe(true);
  });
});
