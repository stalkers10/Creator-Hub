import { and, eq, gt, lte, or, sql } from 'drizzle-orm';

import { badRequest } from '../../lib/errors';
import { env } from '../../config/env';
import { db } from '../../db';
import { dailyUsage, devices, subscriptions } from '../../db/schema';
import { getResetsAt, getUsageDateString, remainingSeconds } from '../../lib/quota';
import type { HeartbeatInput } from './usage.schemas';

// ---------------------------------------------------------------------------
// Shared quota result type — returned by usage endpoints and attached to
// feed responses. Also consumed by the quotaGuard middleware.
// ---------------------------------------------------------------------------

export interface QuotaStatus {
  /** True when the user has an active subscription (FR21). */
  unlimited: boolean;
  /** null when unlimited. */
  remainingSeconds: number | null;
  dailyLimitSeconds: number | null;
  /** ISO string of when the free time resets. null when unlimited. */
  resetsAt: string | null;
  /** True when remaining < QUOTA_WARNING_SECONDS (FR18). */
  warning: boolean;
}

// ---------------------------------------------------------------------------
// FR16 — Device registration
// ---------------------------------------------------------------------------

/**
 * FR16: upsert the device row identified by the X-Device-Id header.
 * Creates it on first call; updates lastSeenAt on subsequent calls.
 *
 * SWE applied:
 *  - Idempotency: safe to call on every app launch, not just the first.
 *  - Fail Fast: the device middleware already validated the UUID format;
 *    this function trusts that the caller checked req.deviceId is set.
 */
export async function registerDevice(deviceId: string): Promise<void> {
  await db
    .insert(devices)
    .values({ id: deviceId })
    .onConflictDoUpdate({
      target: devices.id,
      set: { lastSeenAt: sql`now()` },
    });
}

// Both feed requests and heartbeats advance the server clock. The first event
// opens a session. A gap longer than the cap starts a new session on feed open.
export async function recordHeartbeat(
  input: HeartbeatInput | undefined,
  deviceId: string | undefined,
  userId: string | undefined,
): Promise<QuotaStatus> {
  if (!deviceId && !userId) throw badRequest('A valid X-Device-Id or account is required');
  const now = new Date();
  const usageDate = getUsageDateString(now, env.QUOTA_RESET_UTC_OFFSET_MINUTES);
  const status = await computeQuotaStatus({ deviceId, userId, now });
  if (status.unlimited) return status;
  await db.transaction(async (tx) => {
    if (deviceId) await tx.insert(devices).values({ id: deviceId }).onConflictDoNothing();
    // Lock subjects in a consistent order before merging the two counters (BR3).
    async function lockSubject(subject: { deviceId: string } | { userId: string }) {
      const column = 'deviceId' in subject ? dailyUsage.deviceId : dailyUsage.userId;
      const id = 'deviceId' in subject ? subject.deviceId : subject.userId;
      await tx
        .insert(dailyUsage)
        .values({ ...subject, usageDate })
        .onConflictDoNothing({ target: [column, dailyUsage.usageDate] });
      const [row] = await tx
        .select()
        .from(dailyUsage)
        .where(and(eq(column, id), eq(dailyUsage.usageDate, usageDate)))
        .for('update');
      if (!row) throw new Error('Missing usage row');
      return row;
    }
    const device = deviceId ? await lockSubject({ deviceId }) : undefined;
    const user = userId ? await lockSubject({ userId }) : undefined;
    const used = Math.max(device?.secondsUsed ?? 0, user?.secondsUsed ?? 0);
    const last = Math.max(
      device?.lastHeartbeatAt?.getTime() ?? 0,
      user?.lastHeartbeatAt?.getTime() ?? 0,
    );
    const gap = Math.max(0, Math.floor((now.getTime() - last) / 1000));
    const cap = env.USAGE_HEARTBEAT_MAX_GAP_SECONDS;
    const delta = !last || (!input && gap > cap) ? 0 : Math.min(gap, cap);
    const secondsUsed = Math.min(env.DAILY_FREE_SECONDS, used + delta);
    // Retain fractional seconds even under frequent or concurrent requests.
    const lastHeartbeatAt = last && gap <= cap ? new Date(last + delta * 1000) : now;
    for (const row of [device, user]) {
      if (row)
        await tx
          .update(dailyUsage)
          .set({ secondsUsed, lastHeartbeatAt })
          .where(eq(dailyUsage.id, row.id));
    }
  });
  return computeQuotaStatus({ deviceId, userId, now });
}

// FR14 — Get today's quota status
// ---------------------------------------------------------------------------

/**
 * FR14: return how much free time remains today without modifying any state.
 *
 * SWE applied:
 *  - Command–Query Separation: pure read, no side effects.
 */
export async function getTodayQuota(
  deviceId: string | undefined,
  userId: string | undefined,
): Promise<QuotaStatus> {
  const now = new Date();
  return computeQuotaStatus({ deviceId, userId, now });
}

// ---------------------------------------------------------------------------
// Core: computeQuotaStatus — used by heartbeat, today endpoint, and quotaGuard
// ---------------------------------------------------------------------------

/**
 * Computes the full quota status for the given subject.
 *
 * SWE applied:
 *  - DRY: single authoritative implementation; quotaGuard, heartbeat and
 *    GET /usage/today all call this — no duplicated quota logic.
 *  - BR1: active subscription check runs first (cheapest path, short-circuit).
 *  - BR3: for members, MAX(deviceSeconds, userSeconds) is applied.
 *  - FR17: uses server time only (now is passed in, never from client).
 */
export async function computeQuotaStatus(params: {
  deviceId: string | undefined;
  userId: string | undefined;
  now: Date;
}): Promise<QuotaStatus> {
  const { deviceId, userId, now } = params;
  if (!deviceId && !userId) throw badRequest('A valid X-Device-Id or account is required');

  // BR1 / FR21: check for an active (or cancelled-but-not-yet-expired) subscription.
  // FR28: a cancelled subscription retains access until its endDate.
  if (userId) {
    const [activeSub] = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, userId),
          or(eq(subscriptions.status, 'active'), eq(subscriptions.status, 'cancelled')),
          lte(subscriptions.startDate, now),
          gt(subscriptions.endDate, now),
        ),
      )
      .limit(1);

    if (activeSub) {
      return {
        unlimited: true,
        remainingSeconds: null,
        dailyLimitSeconds: null,
        resetsAt: null,
        warning: false,
      };
    }
  }

  const usageDate = getUsageDateString(now, env.QUOTA_RESET_UTC_OFFSET_MINUTES);
  const resetsAt = getResetsAt(now, env.QUOTA_RESET_UTC_OFFSET_MINUTES);

  // Fetch device seconds and user seconds in parallel (independent reads).
  const [deviceRow, userRow] = await Promise.all([
    deviceId
      ? db
          .select({ secondsUsed: dailyUsage.secondsUsed })
          .from(dailyUsage)
          .where(and(eq(dailyUsage.deviceId, deviceId), eq(dailyUsage.usageDate, usageDate)))
          .limit(1)
          .then((r) => r[0])
      : Promise.resolve(undefined),

    userId
      ? db
          .select({ secondsUsed: dailyUsage.secondsUsed })
          .from(dailyUsage)
          .where(and(eq(dailyUsage.userId, userId), eq(dailyUsage.usageDate, usageDate)))
          .limit(1)
          .then((r) => r[0])
      : Promise.resolve(undefined),
  ]);

  // BR3: for members, take the larger of the two totals.
  const deviceSeconds = deviceRow?.secondsUsed ?? 0;
  const userSeconds = userRow?.secondsUsed ?? 0;
  const secondsUsed = Math.max(deviceSeconds, userSeconds);

  const remaining = remainingSeconds(secondsUsed, env.DAILY_FREE_SECONDS);

  return {
    unlimited: false,
    remainingSeconds: remaining,
    dailyLimitSeconds: env.DAILY_FREE_SECONDS,
    resetsAt: resetsAt.toISOString(),
    warning: remaining > 0 && remaining <= env.QUOTA_WARNING_SECONDS, // FR18
  };
}
