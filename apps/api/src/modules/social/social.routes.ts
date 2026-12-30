import { Router } from 'express';
import { REPORT_TARGET_TYPES, type ReportTargetType } from '@content-platform/shared';
import { and, count, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../../db';
import {
  comments,
  creatorProfiles,
  follows,
  likes,
  notifications,
  posts,
  reports,
  savedPosts,
  users,
} from '../../db/schema';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../../lib/errors';
import { requireAuth, requireRole } from '../../middleware/auth';
import { hasActiveCreatorSubscription } from '../subscriptions/subscription-access.service';

/**
 * Mounted at the API root: paths below are complete.
 */
export const socialRoutes: Router = Router();

const uuidSchema = z.string().uuid();
const commentBodySchema = z.object({ text: z.string().trim().min(1).max(2000) }).strict();
const reportReasonSchema = z.object({ reason: z.string().trim().min(3).max(1000) }).strict();
const createReportSchema = z
  .object({
    targetType: z.enum(REPORT_TARGET_TYPES),
    targetId: z.string().uuid(),
    reason: z.string().trim().min(3).max(1000),
  })
  .strict();

async function getVisiblePostTarget(postId: string) {
  const [post] = await db
    .select({
      id: posts.id,
      creatorId: posts.creatorId,
      isPremium: posts.isPremium,
      moderationStatus: posts.moderationStatus,
      creatorUserId: creatorProfiles.userId,
      creatorStatus: users.status,
    })
    .from(posts)
    .innerJoin(creatorProfiles, eq(creatorProfiles.id, posts.creatorId))
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(posts.id, postId))
    .limit(1);

  if (!post || post.moderationStatus !== 'visible' || post.creatorStatus !== 'active') {
    throw notFound('Post not found');
  }
  return post;
}

async function createReportRecord(
  reporterId: string,
  targetType: ReportTargetType,
  targetId: string,
  reason: string,
) {
  if (targetType === 'post') {
    const [target] = await db
      .select({ id: posts.id })
      .from(posts)
      .where(eq(posts.id, targetId))
      .limit(1);
    if (!target) throw notFound('Post not found');
  } else if (targetType === 'comment') {
    const [target] = await db
      .select({ id: comments.id })
      .from(comments)
      .where(eq(comments.id, targetId))
      .limit(1);
    if (!target) throw notFound('Comment not found');
  } else {
    if (targetId === reporterId) throw badRequest('You cannot report your own account');
    const [target] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);
    if (!target) throw notFound('User not found');
  }

  const [existing] = await db
    .select({ id: reports.id })
    .from(reports)
    .where(
      and(
        eq(reports.reporterId, reporterId),
        eq(reports.targetType, targetType),
        eq(reports.targetId, targetId),
        eq(reports.status, 'open'),
      ),
    )
    .limit(1);
  if (existing) throw conflict('You already have an open report for this item');

  const [created] = await db
    .insert(reports)
    .values({ reporterId, targetType, targetId, reason, status: 'open' })
    .returning();

  return created!;
}

/** FR11 + FR39: toggle follow on a creator and notify the creator on new follows. */
socialRoutes.post(
  '/creators/:id/follow',
  requireAuth,
  requireRole('subscriber'),
  async (req, res) => {
    if (!req.user) throw unauthorized();
    const followerId = req.user.id;
    const creatorId = uuidSchema.parse(req.params.id);
    const result = await db.transaction(async (tx) => {
      const [creator] = await tx
        .select({ id: creatorProfiles.id, userId: creatorProfiles.userId })
        .from(creatorProfiles)
        .where(eq(creatorProfiles.id, creatorId))
        .for('update')
        .limit(1);
      if (!creator) throw notFound('Creator not found');
      if (creator.userId === followerId)
        throw badRequest('You cannot follow your own creator profile');
      const [existing] = await tx
        .select({ followerId: follows.followerId })
        .from(follows)
        .where(and(eq(follows.followerId, followerId), eq(follows.creatorId, creatorId)))
        .limit(1);
      let following: boolean;
      if (existing) {
        await tx
          .delete(follows)
          .where(and(eq(follows.followerId, followerId), eq(follows.creatorId, creatorId)));
        following = false;
      } else {
        await tx.insert(follows).values({ followerId, creatorId }).onConflictDoNothing();
        following = true;
        const [follower] = await tx
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, followerId))
          .limit(1);
        await tx.insert(notifications).values({
          userId: creator.userId,
          type: 'new_follower',
          actorId: followerId,
          message: `${follower?.name ?? 'Someone'} started following you.`,
        });
      }
      const [total] = await tx
        .select({ value: count() })
        .from(follows)
        .where(eq(follows.creatorId, creatorId));
      return { following, followerCount: total?.value ?? 0 };
    });
    res.json(result);
  },
);

/** FR35 + FR39: toggle like on a visible post and notify the creator when liked. */
socialRoutes.post('/posts/:id/like', requireAuth, async (req, res) => {
  if (!req.user) throw unauthorized();
  const userId = req.user.id;
  const postId = uuidSchema.parse(req.params.id);
  const post = await getVisiblePostTarget(postId);

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ postId: likes.postId })
      .from(likes)
      .where(and(eq(likes.userId, userId), eq(likes.postId, postId)))
      .limit(1);

    let liked: boolean;
    if (existing) {
      await tx.delete(likes).where(and(eq(likes.userId, userId), eq(likes.postId, postId)));
      liked = false;
    } else {
      await tx.insert(likes).values({ userId, postId }).onConflictDoNothing();
      liked = true;
      if (post.creatorUserId !== userId) {
        const [actor] = await tx
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        await tx.insert(notifications).values({
          userId: post.creatorUserId,
          type: 'post_liked',
          postId,
          message: `${actor?.name ?? 'Someone'} liked your post.`,
        });
      }
    }

    const [total] = await tx.select({ value: count() }).from(likes).where(eq(likes.postId, postId));
    return { liked, likeCount: total?.value ?? 0 };
  });

  res.json(result);
});

/** FR36 + FR39: comment on a visible post (checking entitlement for premium posts). */
socialRoutes.post('/posts/:id/comments', requireAuth, async (req, res) => {
  if (!req.user) throw unauthorized();
  const userId = req.user.id;
  const postId = uuidSchema.parse(req.params.id);
  const { text } = commentBodySchema.parse(req.body);
  const post = await getVisiblePostTarget(postId);

  if (post.isPremium && post.creatorUserId !== userId) {
    const entitled = await hasActiveCreatorSubscription(userId, post.creatorId);
    if (!entitled)
      throw forbidden('An active subscription is required to comment on members-only posts');
  }

  const created = await db.transaction(async (tx) => {
    const [row] = await tx.insert(comments).values({ userId, postId, text }).returning();
    const [author] = await tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (post.creatorUserId !== userId) {
      await tx.insert(notifications).values({
        userId: post.creatorUserId,
        type: 'post_commented',
        postId,
        message: `${author?.name ?? 'Someone'} commented on your post.`,
      });
    }
    return {
      id: row!.id,
      userName: author?.name ?? 'Member',
      message: row!.text,
      createdAt: row!.createdAt.toISOString(),
    };
  });

  res.status(201).json({ comment: created });
});

/** FR37: save or unsave a visible post to the user's favourites. */
socialRoutes.post('/posts/:id/save', requireAuth, async (req, res) => {
  if (!req.user) throw unauthorized();
  const userId = req.user.id;
  const postId = uuidSchema.parse(req.params.id);
  await getVisiblePostTarget(postId);

  const saved = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ postId: savedPosts.postId })
      .from(savedPosts)
      .where(and(eq(savedPosts.userId, userId), eq(savedPosts.postId, postId)))
      .limit(1);

    if (existing) {
      await tx
        .delete(savedPosts)
        .where(and(eq(savedPosts.userId, userId), eq(savedPosts.postId, postId)));
      return false;
    }
    await tx.insert(savedPosts).values({ userId, postId }).onConflictDoNothing();
    return true;
  });

  res.json({ saved });
});

/** FR40: report a post. */
socialRoutes.post('/posts/:id/report', requireAuth, async (req, res) => {
  if (!req.user) throw unauthorized();
  const postId = uuidSchema.parse(req.params.id);
  const { reason } = reportReasonSchema.parse(req.body);
  const report = await createReportRecord(req.user.id, 'post', postId, reason);
  res.status(201).json({ report });
});

/** FR40: report a post, comment, or user account. */
socialRoutes.post('/reports', requireAuth, async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = createReportSchema.parse(req.body);
  const report = await createReportRecord(
    req.user.id,
    input.targetType,
    input.targetId,
    input.reason,
  );
  res.status(201).json({ report });
});
