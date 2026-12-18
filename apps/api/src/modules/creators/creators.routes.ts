import { Router } from 'express';
import { and, asc, count, desc, eq, gt, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';

import { env } from '../../config/env';
import { db } from '../../db';
import {
  comments,
  creatorProfiles,
  follows,
  likes,
  posts,
  subscriptions,
  users,
} from '../../db/schema';
import { badRequest, notFound, unauthorized } from '../../lib/errors';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth';
import { listPosts } from '../posts/posts.service';
import { listCreatorPlans } from '../subscriptions/subscriptions.service';

export const creatorsRoutes: Router = Router();

const updateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).optional(),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{3,30}$/)
      .nullable()
      .optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    category: z.string().trim().max(60).nullable().optional(),
    socialLinks: z.record(z.string(), z.string().url().max(300)).optional(),
    coverImage: z.string().url().max(1000).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

const discoveryQuerySchema = z
  .object({
    search: z.string().trim().max(80).default(''),
    category: z.string().trim().max(60).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().max(200).optional(),
  })
  .strict();

function decodeCursor(value: string | undefined): { createdAt: Date; id: string } | undefined {
  if (!value) return undefined;
  try {
    const parts = Buffer.from(value, 'base64url').toString().split('|');
    if (parts.length !== 2) throw new Error();
    const [date, id] = parts;
    if (!date || !id) throw new Error();
    const createdAt = new Date(date);
    if (!z.string().uuid().safeParse(id).success || !Number.isFinite(createdAt.getTime()))
      throw new Error();
    return { createdAt, id };
  } catch {
    throw badRequest('Invalid creator page cursor');
  }
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
}

creatorsRoutes.get('/categories', async (_req, res) => {
  const rows = await db
    .selectDistinct({ category: creatorProfiles.category })
    .from(creatorProfiles)
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(and(eq(users.status, 'active'), sql`${creatorProfiles.category} IS NOT NULL`))
    .orderBy(asc(creatorProfiles.category));
  res.json({
    categories: rows.map((row) => row.category).filter((value): value is string => Boolean(value)),
  });
});

creatorsRoutes.get('/', optionalAuth, async (req, res) => {
  const query = discoveryQuerySchema.parse(req.query);
  const cursor = decodeCursor(query.cursor);
  const viewerFollows = alias(follows, 'viewer_follows');
  const filters = [eq(users.status, 'active')];
  if (query.search) {
    const search = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
    filters.push(or(ilike(creatorProfiles.displayName, search), ilike(users.username, search))!);
  }
  if (query.category) filters.push(eq(creatorProfiles.category, query.category));
  if (cursor)
    filters.push(
      or(
        lt(creatorProfiles.createdAt, cursor.createdAt),
        and(eq(creatorProfiles.createdAt, cursor.createdAt), lt(creatorProfiles.id, cursor.id)),
      )!,
    );

  const rows = await db
    .select({
      id: creatorProfiles.id,
      displayName: creatorProfiles.displayName,
      username: users.username,
      profilePicture: creatorProfiles.profilePicture,
      coverImage: creatorProfiles.coverImage,
      bio: creatorProfiles.bio,
      category: creatorProfiles.category,
      followerCount: count(follows.followerId),
      isFollowing: sql<boolean>`${viewerFollows.followerId} IS NOT NULL`,
      createdAt: creatorProfiles.createdAt,
    })
    .from(creatorProfiles)
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .leftJoin(follows, eq(follows.creatorId, creatorProfiles.id))
    .leftJoin(
      viewerFollows,
      and(
        eq(viewerFollows.creatorId, creatorProfiles.id),
        req.user ? eq(viewerFollows.followerId, req.user.id) : sql`false`,
      ),
    )
    .where(and(...filters))
    .groupBy(creatorProfiles.id, users.username, viewerFollows.followerId)
    .orderBy(desc(creatorProfiles.createdAt), desc(creatorProfiles.id))
    .limit(query.limit + 1);

  const hasMore = rows.length > query.limit;
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  res.json({
    creators: page.map(({ createdAt: _createdAt, ...creator }) => creator),
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
  });
});

creatorsRoutes.put('/me', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = updateSchema.parse(req.body);
  if (input.coverImage !== undefined && input.coverImage !== null) {
    const expected = `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME ?? ''}/image/upload/creator_covers/${req.user.id}/`;
    if (!env.CLOUDINARY_CLOUD_NAME || !input.coverImage.startsWith(expected))
      throw badRequest('Invalid cover image reference');
  }
  const [user] = await db.select().from(users).where(eq(users.id, req.user.id)).limit(1);
  if (!user) throw notFound('User not found');
  const { profile, savedUsername } = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(creatorProfiles)
      .where(eq(creatorProfiles.userId, user.id))
      .limit(1);
    const values = {
      displayName: input.displayName ?? existing?.displayName ?? user.name,
      bio: input.bio === undefined ? (existing?.bio ?? user.bio) : input.bio,
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.socialLinks !== undefined ? { socialLinks: input.socialLinks } : {}),
      ...(input.coverImage !== undefined ? { coverImage: input.coverImage } : {}),
    };
    const [savedUser] = await tx
      .update(users)
      .set({
        ...(input.username !== undefined ? { username: input.username } : {}),
        ...(input.displayName !== undefined ? { name: input.displayName } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
      })
      .where(eq(users.id, user.id))
      .returning({ username: users.username });
    const [savedProfile] = existing
      ? await tx
          .update(creatorProfiles)
          .set(values)
          .where(eq(creatorProfiles.userId, user.id))
          .returning()
      : await tx
          .insert(creatorProfiles)
          .values({ userId: user.id, ...values, profilePicture: user.profilePicture })
          .returning();
    return { profile: savedProfile, savedUsername: savedUser?.username ?? null };
  });
  if (!profile) throw badRequest('Creator profile could not be saved');
  res.json({
    creator: {
      id: profile.id,
      displayName: profile.displayName,
      bio: profile.bio,
      profilePicture: profile.profilePicture,
      coverImage: profile.coverImage,
      category: profile.category,
      socialLinks: profile.socialLinks,
      username: savedUsername,
    },
  });
});

/** FR12: audience and post statistics for the authenticated creator. */
creatorsRoutes.get('/me/dashboard', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const [profile] = await db
    .select()
    .from(creatorProfiles)
    .where(eq(creatorProfiles.userId, req.user.id))
    .limit(1);
  if (!profile) throw notFound('Creator profile not found');

  const now = new Date();
  const [[followers], [activeSubs], creatorPosts] = await Promise.all([
    db.select({ value: count() }).from(follows).where(eq(follows.creatorId, profile.id)),
    db
      .select({ value: count() })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.creatorId, profile.id),
          eq(subscriptions.status, 'active'),
          gt(subscriptions.endDate, now),
        ),
      ),
    db
      .select({
        id: posts.id,
        type: posts.type,
        caption: posts.caption,
        isPremium: posts.isPremium,
        moderationStatus: posts.moderationStatus,
        viewCount: posts.viewCount,
        createdAt: posts.createdAt,
      })
      .from(posts)
      .where(eq(posts.creatorId, profile.id))
      .orderBy(desc(posts.createdAt)),
  ]);

  const postIds = creatorPosts.map((post) => post.id);
  const [likeCounts, commentCounts] = postIds.length
    ? await Promise.all([
        db
          .select({ postId: likes.postId, value: count() })
          .from(likes)
          .where(inArray(likes.postId, postIds))
          .groupBy(likes.postId),
        db
          .select({ postId: comments.postId, value: count() })
          .from(comments)
          .where(inArray(comments.postId, postIds))
          .groupBy(comments.postId),
      ])
    : [[], []];

  const likesByPost = new Map(likeCounts.map((row) => [row.postId, row.value]));
  const commentsByPost = new Map(commentCounts.map((row) => [row.postId, row.value]));

  const postStats = creatorPosts.map((post) => ({
    id: post.id,
    type: post.type,
    caption: post.caption,
    isPremium: post.isPremium,
    moderationStatus: post.moderationStatus,
    viewCount: post.viewCount,
    likeCount: likesByPost.get(post.id) ?? 0,
    commentCount: commentsByPost.get(post.id) ?? 0,
    createdAt: post.createdAt.toISOString(),
  }));

  const publishedPosts = postStats.filter((post) => post.moderationStatus === 'visible');
  res.json({
    dashboard: {
      creatorId: profile.id,
      approvalStatus: profile.approvalStatus,
      followerCount: followers?.value ?? 0,
      publishedPostCount: publishedPosts.length,
      activeSubscriberCount: activeSubs?.value ?? 0,
      totalViews: postStats.reduce((sum, post) => sum + post.viewCount, 0),
      totalLikes: postStats.reduce((sum, post) => sum + post.likeCount, 0),
      totalComments: postStats.reduce((sum, post) => sum + post.commentCount, 0),
      posts: postStats,
    },
  });
});

creatorsRoutes.get('/:id', optionalAuth, async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const [profile] = await db
    .select({ profile: creatorProfiles, username: users.username })
    .from(creatorProfiles)
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(and(eq(creatorProfiles.id, id), eq(users.status, 'active')))
    .limit(1);
  if (!profile) throw notFound('Creator not found');
  const [[followers], [published]] = await Promise.all([
    db.select({ value: count() }).from(follows).where(eq(follows.creatorId, id)),
    db
      .select({ value: count() })
      .from(posts)
      .where(and(eq(posts.creatorId, id), eq(posts.moderationStatus, 'visible'))),
  ]);
  const follow = req.user
    ? await db
        .select({ followerId: follows.followerId })
        .from(follows)
        .where(and(eq(follows.creatorId, id), eq(follows.followerId, req.user.id)))
        .limit(1)
    : [];
  const {
    id: creatorId,
    displayName,
    profilePicture,
    coverImage,
    bio,
    category,
    socialLinks,
  } = profile.profile;
  const content = await listPosts({ creatorId, limit: 20 }, req.user?.id);
  const plans = await listCreatorPlans(creatorId);
  res.json({
    creator: {
      id: creatorId,
      displayName,
      profilePicture,
      coverImage,
      bio,
      category,
      username: profile.username,
      socialLinks,
      followerCount: followers?.value ?? 0,
      publishedPostCount: published?.value ?? 0,
      isFollowing: follow.length > 0,
    },
    plans,
    posts: content.posts,
    postsNextCursor: content.nextCursor,
  });
});
