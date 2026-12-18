import { and, count, eq } from 'drizzle-orm';
import type {
  CurrentUserProfile,
  PublicUser,
  PublicUserProfile,
  UserPreferences,
} from '@content-platform/shared';

import { env } from '../../config/env';
import { db } from '../../db';
import { creatorProfiles, userPreferences, users, type User } from '../../db/schema';
import { follows, posts, subscriptions } from '../../db/schema';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { signToken } from '../../lib/jwt';
import { hashPassword, verifyPassword } from '../../lib/password';
import type {
  ChangePasswordInput,
  CreatorModeInput,
  UpdatePreferencesInput,
  UpdateProfileInput,
} from './users.schemas';

const DEFAULT_PREFERENCES: UserPreferences = { pushNotifications: true, emailUpdates: false };

export function toPublicUser(user: User, isCreator: boolean): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isCreator,
    isAdmin: user.isAdmin,
  };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** FR1/FR2/FR3: fetch a user with their creator status by id. */
export async function getPublicUserById(id: string): Promise<PublicUser> {
  const rows = await db
    .select({ user: users, creatorId: creatorProfiles.id })
    .from(users)
    .leftJoin(creatorProfiles, eq(creatorProfiles.userId, users.id))
    .where(eq(users.id, id))
    .limit(1);

  const row = rows[0];
  if (!row) throw notFound('User not found');
  return toPublicUser(row.user, row.user.role === 'creator');
}

export async function getCurrentUserProfile(id: string): Promise<CurrentUserProfile> {
  const [row] = await db
    .select({ user: users, preferences: userPreferences })
    .from(users)
    .leftJoin(userPreferences, eq(userPreferences.userId, users.id))
    .where(eq(users.id, id))
    .limit(1);
  if (!row) throw notFound('User not found');
  let creatorStats: CurrentUserProfile['creatorStats'];
  let subscriberStats: CurrentUserProfile['subscriberStats'];
  if (row.user.role === 'creator') {
    const [creator] = await db
      .select()
      .from(creatorProfiles)
      .where(eq(creatorProfiles.userId, id))
      .limit(1);
    if (creator) {
      const [[published], [followers]] = await Promise.all([
        db
          .select({ value: count() })
          .from(posts)
          .where(and(eq(posts.creatorId, creator.id), eq(posts.moderationStatus, 'visible'))),
        db.select({ value: count() }).from(follows).where(eq(follows.creatorId, creator.id)),
      ]);
      creatorStats = {
        publishedPostCount: published?.value ?? 0,
        followerCount: followers?.value ?? 0,
      };
    }
    if (creator) {
      return {
        id: row.user.id,
        name: row.user.name,
        email: row.user.email,
        role: row.user.role,
        bio: row.user.bio,
        profilePicture: row.user.profilePicture,
        username: row.user.username,
        createdAt: row.user.createdAt.toISOString(),
        creatorStats,
        creatorProfile: {
          displayName: creator.displayName,
          username: row.user.username,
          coverImage: creator.coverImage,
          category: creator.category,
          socialLinks: creator.socialLinks,
        },
        preferences: row.preferences
          ? {
              pushNotifications: row.preferences.pushNotifications,
              emailUpdates: row.preferences.emailUpdates,
            }
          : DEFAULT_PREFERENCES,
      };
    }
  } else if (row.user.role === 'subscriber') {
    const [[activeSubscriptions], [followedCreators]] = await Promise.all([
      db
        .select({ value: count() })
        .from(subscriptions)
        .where(and(eq(subscriptions.userId, id), eq(subscriptions.status, 'active'))),
      db.select({ value: count() }).from(follows).where(eq(follows.followerId, id)),
    ]);
    subscriberStats = {
      activeSubscriptionCount: activeSubscriptions?.value ?? 0,
      followedCreatorCount: followedCreators?.value ?? 0,
    };
  }
  return {
    id: row.user.id,
    name: row.user.name,
    email: row.user.email,
    role: row.user.role,
    bio: row.user.bio,
    profilePicture: row.user.profilePicture,
    username: row.user.username,
    createdAt: row.user.createdAt.toISOString(),
    ...(creatorStats ? { creatorStats } : {}),
    ...(subscriberStats ? { subscriberStats } : {}),
    preferences: row.preferences
      ? {
          pushNotifications: row.preferences.pushNotifications,
          emailUpdates: row.preferences.emailUpdates,
        }
      : DEFAULT_PREFERENCES,
  };
}

export async function getPublicProfile(id: string): Promise<PublicUserProfile> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), eq(users.status, 'active')))
    .limit(1);
  if (!user || user.role === 'admin') throw notFound('User not found');
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    bio: user.bio,
    profilePicture: user.profilePicture,
    username: user.username,
    createdAt: user.createdAt.toISOString(),
  };
}

function profilePictureUrl(userId: string, publicId: string): string {
  const cloudName = env.CLOUDINARY_CLOUD_NAME;
  const prefix = `user_profiles/${userId}/`;
  const generatedId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!cloudName)
    throw new AppError(503, 'MEDIA_NOT_CONFIGURED', 'Profile photo uploads are not configured.');
  if (!publicId.startsWith(prefix) || !generatedId.test(publicId.slice(prefix.length))) {
    throw badRequest('The uploaded profile picture does not belong to this account');
  }
  const encodedId = publicId.split('/').map(encodeURIComponent).join('/');
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${encodedId}`;
}

export async function updateCurrentUserProfile(
  id: string,
  input: UpdateProfileInput,
): Promise<CurrentUserProfile> {
  const profilePicture =
    input.profilePicturePublicId === undefined
      ? undefined
      : profilePictureUrl(id, input.profilePicturePublicId);
  await db.transaction(async (tx) => {
    const userChanges: Partial<Pick<User, 'name' | 'username' | 'bio' | 'profilePicture'>> = {};
    if (input.name !== undefined) userChanges.name = input.name;
    if (input.username !== undefined) userChanges.username = input.username;
    if (input.bio !== undefined) userChanges.bio = input.bio;
    if (profilePicture !== undefined) userChanges.profilePicture = profilePicture;

    const [updatedUser] = await tx
      .update(users)
      .set(userChanges)
      .where(eq(users.id, id))
      .returning();
    if (!updatedUser) throw notFound('User not found');

    if (updatedUser.role === 'creator') {
      const [creatorProfile] = await tx
        .select()
        .from(creatorProfiles)
        .where(eq(creatorProfiles.userId, id))
        .limit(1);
      const creatorChanges = {
        ...(input.name !== undefined ? { displayName: input.name } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(profilePicture !== undefined ? { profilePicture } : {}),
      };
      if (creatorProfile) {
        await tx.update(creatorProfiles).set(creatorChanges).where(eq(creatorProfiles.userId, id));
      } else {
        await tx.insert(creatorProfiles).values({
          userId: id,
          displayName: input.name ?? updatedUser.name,
          bio: input.bio ?? updatedUser.bio,
          profilePicture: profilePicture ?? updatedUser.profilePicture,
        });
      }
    }
  });
  return getCurrentUserProfile(id);
}

export async function updateCurrentUserPreferences(
  id: string,
  input: UpdatePreferencesInput,
): Promise<UserPreferences> {
  const [preferences] = await db
    .insert(userPreferences)
    .values({ userId: id, ...input })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { ...input, updatedAt: new Date() },
    })
    .returning({
      pushNotifications: userPreferences.pushNotifications,
      emailUpdates: userPreferences.emailUpdates,
    });
  if (!preferences) throw notFound('User preferences could not be saved');
  return preferences;
}

export async function changeCurrentUserPassword(
  id: string,
  input: ChangePasswordInput,
): Promise<void> {
  const [user] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!user) throw notFound('User not found');
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new AppError(400, 'CURRENT_PASSWORD_INVALID', 'Current password is incorrect');
  }
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(input.newPassword) })
    .where(eq(users.id, id));
}

/** FR5: switch creator mode on or off for a registered user (admins cannot switch). */
export async function setCreatorMode(
  userId: string,
  input: CreatorModeInput,
): Promise<{ user: PublicUser; token: string }> {
  const updatedUser = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .for('update')
      .limit(1);
    if (!existing) throw notFound('User not found');
    if (existing.role === 'admin' || existing.isAdmin) {
      throw forbidden('Administrator accounts cannot switch creator mode');
    }

    if (input.enable) {
      if (existing.role === 'creator') throw conflict('Creator mode is already enabled');
      const [user] = await tx
        .update(users)
        .set({ role: 'creator' })
        .where(eq(users.id, userId))
        .returning();
      if (!user) throw notFound('User not found');

      const [profile] = await tx
        .select({ id: creatorProfiles.id })
        .from(creatorProfiles)
        .where(eq(creatorProfiles.userId, userId))
        .limit(1);
      if (profile) {
        if (input.displayName) {
          await tx
            .update(creatorProfiles)
            .set({ displayName: input.displayName })
            .where(eq(creatorProfiles.userId, userId));
        }
      } else {
        await tx.insert(creatorProfiles).values({
          userId,
          displayName: input.displayName ?? user.name,
          bio: user.bio,
          profilePicture: user.profilePicture,
        });
      }
      return user;
    }

    if (existing.role !== 'creator') throw conflict('Creator mode is not enabled on this account');
    const [user] = await tx
      .update(users)
      .set({ role: 'subscriber' })
      .where(eq(users.id, userId))
      .returning();
    if (!user) throw notFound('User not found');
    return user;
  });

  return {
    user: toPublicUser(updatedUser, updatedUser.role === 'creator'),
    token: signToken(updatedUser),
  };
}
