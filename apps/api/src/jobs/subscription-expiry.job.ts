import { and, eq, gt, lte } from 'drizzle-orm';

import { env } from '../config/env';
import { db } from '../db';
import { notifications, subscriptions } from '../db/schema';
import { logger } from '../lib/logger';
import { expireSubscriptions } from '../modules/subscriptions/subscriptions.service';

/**
 * FR26 / FR27 / FR28:
 *  - Mark active subscriptions whose endDate has passed as 'expired' and notify users.
 *  - Send idempotent expiry reminders within SUBSCRIPTION_REMINDER_DAYS (skipping cancelled ones).
 */
export async function runSubscriptionExpiryJob(
  now = new Date(),
): Promise<{ expiredCount: number; reminderCount: number }> {
  const expired = await expireSubscriptions(now);

  for (const sub of expired) {
    await db.insert(notifications).values({
      userId: sub.userId,
      type: 'subscription_expired',
      message: 'Your subscription has expired. Renew to regain unlimited access.',
    });
  }

  const reminderDeadline = new Date(now.getTime() + env.SUBSCRIPTION_REMINDER_DAYS * 86_400_000);
  const expiringSoon = await db
    .select({ id: subscriptions.id, userId: subscriptions.userId, endDate: subscriptions.endDate })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.status, 'active'),
        eq(subscriptions.cancelAtPeriodEnd, false),
        gt(subscriptions.endDate, now),
        lte(subscriptions.endDate, reminderDeadline),
      ),
    );

  let reminderCount = 0;
  for (const sub of expiringSoon) {
    if (!sub.endDate) continue;
    const endDateStr = sub.endDate.toISOString().slice(0, 10);
    const message = `Your subscription expires on ${endDateStr}. Renew now to keep unlimited access.`;
    const [existing] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, sub.userId),
          eq(notifications.type, 'subscription_reminder'),
          eq(notifications.message, message),
        ),
      )
      .limit(1);

    if (!existing) {
      await db.insert(notifications).values({
        userId: sub.userId,
        type: 'subscription_reminder',
        message,
      });
      reminderCount += 1;
    }
  }

  logger.info({ expiredCount: expired.length, reminderCount }, 'Subscription expiry job completed');
  return { expiredCount: expired.length, reminderCount };
}
