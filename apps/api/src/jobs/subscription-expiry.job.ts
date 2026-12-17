import { and, eq, gt, lte } from 'drizzle-orm';
import { subDays } from 'date-fns';

import { db } from '../db';
import { notifications, subscriptions } from '../db/schema';
import { logger } from '../lib/logger';
import { expireSubscriptions } from '../modules/subscriptions/subscriptions.service';

/** Expires valid terms; period-end cancellations remain active until this job reaches their end date. */
export async function runSubscriptionExpiryJob(): Promise<void> {
  const expired = await expireSubscriptions();
  logger.info({ expiredCount: expired.length }, 'Subscription expiry job completed');
}
