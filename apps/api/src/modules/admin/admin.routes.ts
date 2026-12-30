import { Router } from 'express';
import {
  MODERATION_STATUSES,
  PAYMENT_STATUSES,
  REPORT_TARGET_TYPES,
} from '@content-platform/shared';
import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../../db';
import {
  adminActions,
  creatorProfiles,
  payments,
  posts,
  reports,
  subscriptionPlans,
  subscriptions,
  users,
} from '../../db/schema';
import { badRequest, notFound, unauthorized } from '../../lib/errors';
import { requireAdmin, requireAuth } from '../../middleware/auth';

export const adminRoutes: Router = Router();

const uuidSchema = z.string().uuid();
const listReportsQuerySchema = z
  .object({
    status: z.enum(['open', 'resolved', 'dismissed']).optional(),
    targetType: z.enum(REPORT_TARGET_TYPES).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const reviewReportBodySchema = z
  .object({
    status: z.enum(['resolved', 'dismissed']),
    moderationStatus: z.enum(MODERATION_STATUSES).optional(),
    userStatus: z.enum(['active', 'suspended', 'banned']).optional(),
  })
  .strict();

const moderatePostBodySchema = z
  .object({
    moderationStatus: z.enum(MODERATION_STATUSES),
  })
  .strict();

const listUsersQuerySchema = z
  .object({
    status: z.enum(['active', 'suspended', 'banned']).optional(),
    role: z.enum(['subscriber', 'creator', 'admin']).optional(),
    search: z.string().trim().max(80).default(''),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const updateUserStatusSchema = z
  .object({
    status: z.enum(['active', 'suspended', 'banned']),
  })
  .strict();

const listTransactionsQuerySchema = z
  .object({
    status: z.enum(PAYMENT_STATUSES).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

adminRoutes.use(requireAuth, requireAdmin);

adminRoutes.get('/activity', async (_req, res) => {
  const actions = await db
    .select()
    .from(adminActions)
    .orderBy(desc(adminActions.createdAt))
    .limit(100);
  res.json({ actions });
});

/** FR43: platform-wide summary metrics. */
adminRoutes.get('/dashboard', async (_req, res) => {
  const [userCounts, creatorCounts, postCounts, subscriptionCounts, paymentCounts, reportCounts] =
    await Promise.all([
      db
        .select({
          total: count(),
          active: sql<number>`count(*) filter (where ${users.status} = 'active')::int`,
          suspended: sql<number>`count(*) filter (where ${users.status} = 'suspended')::int`,
          banned: sql<number>`count(*) filter (where ${users.status} = 'banned')::int`,
          creators: sql<number>`count(*) filter (where ${users.role} = 'creator')::int`,
          subscribers: sql<number>`count(*) filter (where ${users.role} = 'subscriber')::int`,
        })
        .from(users),
      db
        .select({
          total: count(),
          pendingApproval: sql<number>`count(*) filter (where ${creatorProfiles.approvalStatus} = 'pending')::int`,
          approved: sql<number>`count(*) filter (where ${creatorProfiles.approvalStatus} = 'approved')::int`,
          rejected: sql<number>`count(*) filter (where ${creatorProfiles.approvalStatus} = 'rejected')::int`,
        })
        .from(creatorProfiles),
      db
        .select({
          total: count(),
          visible: sql<number>`count(*) filter (where ${posts.moderationStatus} = 'visible')::int`,
          hidden: sql<number>`count(*) filter (where ${posts.moderationStatus} = 'hidden')::int`,
          removed: sql<number>`count(*) filter (where ${posts.moderationStatus} = 'removed')::int`,
        })
        .from(posts),
      db
        .select({
          total: count(),
          active: sql<number>`count(*) filter (where ${subscriptions.status} = 'active')::int`,
          pending: sql<number>`count(*) filter (where ${subscriptions.status} = 'pending')::int`,
          cancelled: sql<number>`count(*) filter (where ${subscriptions.status} = 'cancelled')::int`,
          expired: sql<number>`count(*) filter (where ${subscriptions.status} = 'expired')::int`,
        })
        .from(subscriptions),
      db
        .select({
          total: count(),
          success: sql<number>`count(*) filter (where ${payments.status} = 'success')::int`,
          pending: sql<number>`count(*) filter (where ${payments.status} = 'pending')::int`,
          failed: sql<number>`count(*) filter (where ${payments.status} = 'failed')::int`,
          totalRevenueXaf: sql<number>`coalesce(sum(case when ${payments.status} = 'success' and ${payments.currency} = 'XAF' then ${payments.amount} else 0 end), 0)::int`,
        })
        .from(payments),
      db
        .select({
          total: count(),
          open: sql<number>`count(*) filter (where ${reports.status} = 'open')::int`,
          resolved: sql<number>`count(*) filter (where ${reports.status} = 'resolved')::int`,
          dismissed: sql<number>`count(*) filter (where ${reports.status} = 'dismissed')::int`,
        })
        .from(reports),
    ]);

  res.json({
    dashboard: {
      users: userCounts[0],
      creators: creatorCounts[0],
      posts: postCounts[0],
      subscriptions: subscriptionCounts[0],
      payments: paymentCounts[0],
      reports: reportCounts[0],
    },
  });
});

/** FR41: list user-submitted reports. */
adminRoutes.get('/reports', async (req, res) => {
  const query = listReportsQuerySchema.parse(req.query);
  const filters = [];
  if (query.status) filters.push(eq(reports.status, query.status));
  if (query.targetType) filters.push(eq(reports.targetType, query.targetType));

  const rows = await db
    .select({
      id: reports.id,
      targetType: reports.targetType,
      targetId: reports.targetId,
      reason: reports.reason,
      status: reports.status,
      createdAt: reports.createdAt,
      reporter: {
        id: users.id,
        name: users.name,
        email: users.email,
      },
    })
    .from(reports)
    .innerJoin(users, eq(users.id, reports.reporterId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(reports.createdAt))
    .limit(query.limit);

  res.json({
    reports: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
  });
});

/** FR41: review a report and optionally apply moderation action to its target. */
adminRoutes.patch('/reports/:id', async (req, res) => {
  const id = uuidSchema.parse(req.params.id);
  const input = reviewReportBodySchema.parse(req.body);
  if (!req.user) throw unauthorized();
  const adminId = req.user.id;

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(reports)
      .where(eq(reports.id, id))
      .limit(1)
      .for('update');
    if (!existing) throw notFound('Report not found');

    if (existing.status !== 'open') throw badRequest('This report has already been reviewed');
    if (input.moderationStatus && existing.targetType === 'post') {
      await tx
        .update(posts)
        .set({ moderationStatus: input.moderationStatus, updatedAt: new Date() })
        .where(eq(posts.id, existing.targetId));
    }
    if (input.userStatus && existing.targetType === 'user') {
      if (existing.targetId === adminId)
        throw badRequest('You cannot change your own account status');
      await tx
        .update(users)
        .set({ status: input.userStatus })
        .where(eq(users.id, existing.targetId));
    }

    const [saved] = await tx
      .update(reports)
      .set({ status: input.status })
      .where(eq(reports.id, id))
      .returning();
    await tx.insert(adminActions).values({
      actorId: adminId,
      action: ['Report', input.status, input.moderationStatus, input.userStatus]
        .filter(Boolean)
        .join(' · '),
      targetId: id,
    });
    return saved!;
  });

  res.json({ report: { ...updated, createdAt: updated.createdAt.toISOString() } });
});

/** FR41: moderate a post directly (visible / hidden / removed) and close open post reports. */
adminRoutes.patch('/posts/:id/moderate', async (req, res) => {
  const id = uuidSchema.parse(req.params.id);
  const { moderationStatus } = moderatePostBodySchema.parse(req.body);

  const moderated = await db.transaction(async (tx) => {
    const [post] = await tx
      .update(posts)
      .set({ moderationStatus, updatedAt: new Date() })
      .where(eq(posts.id, id))
      .returning({
        id: posts.id,
        creatorId: posts.creatorId,
        type: posts.type,
        moderationStatus: posts.moderationStatus,
        updatedAt: posts.updatedAt,
      });
    if (!post) throw notFound('Post not found');

    if (moderationStatus !== 'visible') {
      await tx
        .update(reports)
        .set({ status: 'resolved' })
        .where(
          and(eq(reports.targetType, 'post'), eq(reports.targetId, id), eq(reports.status, 'open')),
        );
    }
    await tx
      .insert(adminActions)
      .values({ actorId: req.user!.id, action: 'Post · ' + moderationStatus, targetId: id });
    return post;
  });

  res.json({ post: { ...moderated, updatedAt: moderated.updatedAt.toISOString() } });
});

/** FR42: list user accounts (without password hashes). */
adminRoutes.get('/users', async (req, res) => {
  const query = listUsersQuerySchema.parse(req.query);
  const filters = [];
  if (query.status) filters.push(eq(users.status, query.status));
  if (query.role) filters.push(eq(users.role, query.role));
  if (query.search) {
    const pattern = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
    filters.push(
      or(ilike(users.name, pattern), ilike(users.email, pattern), ilike(users.username, pattern))!,
    );
  }

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      username: users.username,
      role: users.role,
      status: users.status,
      isAdmin: users.isAdmin,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(query.limit);

  res.json({
    users: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
  });
});

/** FR42: activate, suspend, or ban a user account. */
adminRoutes.patch('/users/:id', async (req, res) => {
  if (!req.user) throw unauthorized();
  const id = uuidSchema.parse(req.params.id);
  const { status } = updateUserStatusSchema.parse(req.body);
  if (id === req.user.id) throw badRequest('You cannot modify your own account status');

  const updated = await db.transaction(async (tx) => {
    const [updated] = await tx.update(users).set({ status }).where(eq(users.id, id)).returning({
      id: users.id,
      name: users.name,
      email: users.email,
      username: users.username,
      role: users.role,
      status: users.status,
      isAdmin: users.isAdmin,
      createdAt: users.createdAt,
    });

    if (!updated) throw notFound('User not found');
    await tx
      .insert(adminActions)
      .values({ actorId: req.user!.id, action: 'Account · ' + status, targetId: id });
    return updated;
  });
  res.json({ user: { ...updated, createdAt: updated.createdAt.toISOString() } });
});

/** FR43: review payment transactions across the platform. */
adminRoutes.get('/transactions', async (req, res) => {
  const query = listTransactionsQuerySchema.parse(req.query);
  const rows = await db
    .select({
      id: payments.id,
      subscriptionId: payments.subscriptionId,
      amount: payments.amount,
      currency: payments.currency,
      operator: payments.operator,
      phoneNumber: payments.phoneNumber,
      providerReference: payments.providerReference,
      isRenewal: payments.isRenewal,
      status: payments.status,
      createdAt: payments.createdAt,
      confirmedAt: payments.confirmedAt,
      subscriber: {
        id: users.id,
        name: users.name,
        email: users.email,
      },
      planName: sql<string>`coalesce(${subscriptions.planName}, ${subscriptionPlans.name})`,
      creatorName: creatorProfiles.displayName,
    })
    .from(payments)
    .innerJoin(subscriptions, eq(subscriptions.id, payments.subscriptionId))
    .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
    .innerJoin(users, eq(users.id, subscriptions.userId))
    .leftJoin(
      creatorProfiles,
      eq(
        creatorProfiles.id,
        sql`coalesce(${subscriptions.creatorId}, ${subscriptionPlans.creatorId})`,
      ),
    )
    .where(query.status ? eq(payments.status, query.status) : undefined)
    .orderBy(desc(payments.createdAt))
    .limit(query.limit);

  res.json({
    transactions: rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
    })),
  });
});

adminRoutes.get('/creators/pending', async (_req, res) => {
  const creators = await db
    .select({
      id: creatorProfiles.id,
      userId: users.id,
      displayName: creatorProfiles.displayName,
      username: users.username,
      createdAt: creatorProfiles.createdAt,
    })
    .from(creatorProfiles)
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(creatorProfiles.approvalStatus, 'pending'))
    .orderBy(desc(creatorProfiles.createdAt));
  res.json({ creators });
});
adminRoutes.patch('/creators/:id/approval', async (req, res) => {
  const id = uuidSchema.parse(req.params.id);
  const { approvalStatus } = z
    .object({ approvalStatus: z.enum(['approved', 'rejected']) })
    .strict()
    .parse(req.body);
  const creator = await db.transaction(async (tx) => {
    const [creator] = await tx
      .update(creatorProfiles)
      .set({ approvalStatus })
      .where(eq(creatorProfiles.id, id))
      .returning({ id: creatorProfiles.id, approvalStatus: creatorProfiles.approvalStatus });
    if (!creator) throw notFound('Creator profile not found');
    await tx
      .insert(adminActions)
      .values({ actorId: req.user!.id, action: 'Creator · ' + approvalStatus, targetId: id });
    return creator;
  });
  res.json({ creator });
});
