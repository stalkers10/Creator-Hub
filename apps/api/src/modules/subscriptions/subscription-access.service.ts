import { and, eq, gt, inArray, isNull, lte, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { db } from '../../db';
import { creatorProfiles, subscriptions, users } from '../../db/schema';

const subscriberUsers = alias(users, 'subscription_owner');
const creatorUsers = alias(users, 'subscription_creator');

/** Only a paid, backend-verified active subscription with an in-range term grants premium access. */
export async function getEntitledCreatorIds(
  userId: string,
  creatorIds: string[],
): Promise<Set<string>> {
  if (creatorIds.length === 0) return new Set();
  const now = new Date();
  const rows = await db
    .select({ creatorId: subscriptions.creatorId })
    .from(subscriptions)
    .innerJoin(creatorProfiles, eq(creatorProfiles.id, subscriptions.creatorId))
    .innerJoin(subscriberUsers, eq(subscriberUsers.id, subscriptions.userId))
    .innerJoin(creatorUsers, eq(creatorUsers.id, creatorProfiles.userId))
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriberUsers.status, 'active'),
        eq(subscriberUsers.role, 'subscriber'),
        eq(subscriptions.status, 'active'),
        eq(creatorProfiles.approvalStatus, 'approved'),
        eq(creatorUsers.status, 'active'),
        eq(creatorUsers.role, 'creator'),
        inArray(subscriptions.creatorId, creatorIds),
        lte(subscriptions.startDate, now),
        or(isNull(subscriptions.endDate), gt(subscriptions.endDate, now)),
      ),
    );
  return new Set(rows.map((row) => row.creatorId).filter((id): id is string => id !== null));
}

export async function hasActiveCreatorSubscription(
  userId: string,
  creatorId: string,
): Promise<boolean> {
  return (await getEntitledCreatorIds(userId, [creatorId])).has(creatorId);
}
