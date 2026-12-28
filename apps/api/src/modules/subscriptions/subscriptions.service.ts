import { and, count, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { db } from '../../db';
import {
  creatorProfiles,
  notifications,
  payments,
  subscriptionPlans,
  subscriptions,
  users,
} from '../../db/schema';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { getTransactionStatus, type CampayTransactionStatus } from '../../lib/campay';
import { campayPaymentGateway, isCampayConfigured } from '../payments/campay.gateway';
import type { CreatePlanInput, UpdatePlanInput } from './subscriptions.types';

const durationForInterval = (interval: 'monthly' | 'yearly') => (interval === 'monthly' ? 30 : 365);
const paymentCreatorUsers = alias(users, 'payment_creator');

function addBillingInterval(start: Date, interval: 'monthly' | 'yearly'): Date {
  const result = new Date(start);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  if (interval === 'monthly') result.setUTCMonth(result.getUTCMonth() + 1);
  else result.setUTCFullYear(result.getUTCFullYear() + 1);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export async function requireApprovedCreator(userId: string) {
  const [creator] = await db
    .select({ profile: creatorProfiles, role: users.role, userStatus: users.status })
    .from(creatorProfiles)
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(creatorProfiles.userId, userId))
    .limit(1);
  if (
    !creator ||
    creator.role !== 'creator' ||
    creator.userStatus !== 'active' ||
    creator.profile.approvalStatus !== 'approved'
  ) {
    throw forbidden('An approved, active creator account is required');
  }
  return creator.profile;
}

export async function listActivePlans() {
  const rows = await db
    .select({
      id: subscriptionPlans.id,
      creatorId: subscriptionPlans.creatorId,
      creatorDisplayName: creatorProfiles.displayName,
      name: subscriptionPlans.name,
      description: subscriptionPlans.description,
      price: subscriptionPlans.price,
      currency: subscriptionPlans.currency,
      billingInterval: subscriptionPlans.billingInterval,
      durationDays: subscriptionPlans.durationDays,
      benefits: subscriptionPlans.benefits,
      approvalStatus: creatorProfiles.approvalStatus,
      creatorStatus: users.status,
      creatorRole: users.role,
    })
    .from(subscriptionPlans)
    .leftJoin(creatorProfiles, eq(creatorProfiles.id, subscriptionPlans.creatorId))
    .leftJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(subscriptionPlans.isActive, true))
    .orderBy(subscriptionPlans.price);

  return rows
    .filter(
      (row) =>
        row.creatorId === null ||
        (row.approvalStatus === 'approved' &&
          row.creatorStatus === 'active' &&
          row.creatorRole === 'creator'),
    )
    .map(({ approvalStatus: _approval, creatorStatus: _status, creatorRole: _role, ...plan }) => ({
      ...plan,
      priceXaf: plan.currency === 'XAF' ? plan.price : 0,
    }));
}

export async function listCreatorPlans(creatorId: string) {
  const [creator] = await db
    .select({
      approvalStatus: creatorProfiles.approvalStatus,
      userStatus: users.status,
      role: users.role,
    })
    .from(creatorProfiles)
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(creatorProfiles.id, creatorId))
    .limit(1);
  if (
    !creator ||
    creator.role !== 'creator' ||
    creator.userStatus !== 'active' ||
    creator.approvalStatus !== 'approved'
  )
    return [];
  const plans = await db
    .select({
      id: subscriptionPlans.id,
      name: subscriptionPlans.name,
      description: subscriptionPlans.description,
      price: subscriptionPlans.price,
      currency: subscriptionPlans.currency,
      billingInterval: subscriptionPlans.billingInterval,
      durationDays: subscriptionPlans.durationDays,
      benefits: subscriptionPlans.benefits,
    })
    .from(subscriptionPlans)
    .where(and(eq(subscriptionPlans.creatorId, creatorId), eq(subscriptionPlans.isActive, true)))
    .orderBy(subscriptionPlans.price);
  return plans.map((plan) => ({ ...plan, priceXaf: plan.currency === 'XAF' ? plan.price : 0 }));
}

export async function listManagedPlans(userId: string) {
  const creator = await requireApprovedCreator(userId);
  await expireSubscriptions();
  const rows = await db
    .select({
      plan: subscriptionPlans,
      subscriberCount: sql<number>`count(distinct case when ${subscriptions.status} = 'active' then ${subscriptions.userId} end)::int`,
      subscriptionCount: sql<number>`count(${subscriptions.id})::int`,
    })
    .from(subscriptionPlans)
    .leftJoin(subscriptions, eq(subscriptions.planId, subscriptionPlans.id))
    .where(eq(subscriptionPlans.creatorId, creator.id))
    .groupBy(subscriptionPlans.id)
    .orderBy(desc(subscriptionPlans.createdAt));
  return rows.map(({ plan, subscriberCount, subscriptionCount }) => ({
    ...plan,
    subscriberCount,
    subscriptionCount,
  }));
}

export async function createPlan(userId: string, input: CreatePlanInput) {
  const creator = await requireApprovedCreator(userId);
  const [plan] = await db
    .insert(subscriptionPlans)
    .values({
      creatorId: creator.id,
      name: input.name,
      description: input.description ?? null,
      price: input.price,
      priceXaf: input.currency === 'XAF' ? input.price : 0,
      currency: input.currency,
      billingInterval: input.billingInterval,
      durationDays: durationForInterval(input.billingInterval),
      benefits: input.benefits,
      isActive: input.isActive ?? true,
    })
    .returning();
  return plan;
}

export async function updatePlan(userId: string, planId: string, input: UpdatePlanInput) {
  const creator = await requireApprovedCreator(userId);
  const [existing] = await db
    .select()
    .from(subscriptionPlans)
    .where(and(eq(subscriptionPlans.id, planId), eq(subscriptionPlans.creatorId, creator.id)))
    .limit(1);
  if (!existing) throw notFound('Plan not found');
  const interval = input.billingInterval ?? existing.billingInterval;
  const currency = input.currency ?? existing.currency;
  const price = input.price ?? existing.price;
  const [plan] = await db
    .update(subscriptionPlans)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.benefits !== undefined ? { benefits: input.benefits } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      billingInterval: interval,
      durationDays: durationForInterval(interval),
      currency,
      price,
      priceXaf: currency === 'XAF' ? price : 0,
      updatedAt: new Date(),
    })
    .where(eq(subscriptionPlans.id, planId))
    .returning();
  return plan;
}

export async function deletePlan(userId: string, planId: string) {
  const creator = await requireApprovedCreator(userId);
  await db.transaction(async (tx) => {
    const [plan] = await tx
      .select({ id: subscriptionPlans.id })
      .from(subscriptionPlans)
      .where(and(eq(subscriptionPlans.id, planId), eq(subscriptionPlans.creatorId, creator.id)))
      .for('update')
      .limit(1);
    if (!plan) throw notFound('Plan not found');
    const [dependencies] = await tx
      .select({ value: count() })
      .from(subscriptions)
      .where(eq(subscriptions.planId, planId));
    if ((dependencies?.value ?? 0) > 0)
      throw conflict(
        'This plan has subscription history and cannot be deleted. Deactivate it instead.',
      );
    await tx.delete(subscriptionPlans).where(eq(subscriptionPlans.id, planId));
  });
}

async function formatMembership(subscriptionId: string, userId: string) {
  const [row] = await db
    .select({
      sub: subscriptions,
      creator: {
        id: creatorProfiles.id,
        displayName: creatorProfiles.displayName,
        profilePicture: creatorProfiles.profilePicture,
      },
      plan: subscriptionPlans,
    })
    .from(subscriptions)
    .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
    .leftJoin(
      creatorProfiles,
      eq(
        creatorProfiles.id,
        sql`coalesce(${subscriptions.creatorId}, ${subscriptionPlans.creatorId})`,
      ),
    )
    .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userId, userId)))
    .limit(1);
  if (!row) throw notFound('Subscription not found');
  return {
    id: row.sub.id,
    creator: {
      id: row.creator?.id ?? null,
      displayName: row.creator?.displayName ?? 'Creator unavailable',
      profilePicture: row.creator?.profilePicture ?? null,
    },
    plan: {
      id: row.plan.id,
      name: row.sub.planName ?? row.plan.name,
      price: row.sub.planPrice ?? row.plan.price,
      currency: row.sub.planCurrency ?? row.plan.currency,
      billingInterval: row.sub.planBillingInterval ?? row.plan.billingInterval,
      durationDays: row.sub.planBillingInterval
        ? durationForInterval(row.sub.planBillingInterval)
        : row.plan.durationDays,
      description: row.sub.planDescription ?? row.plan.description,
      benefits: row.sub.planBenefits ?? row.plan.benefits,
    },
    status: row.sub.status,
    startDate: row.sub.startDate?.toISOString() ?? null,
    endDate: row.sub.endDate?.toISOString() ?? null,
    cancelAtPeriodEnd: row.sub.cancelAtPeriodEnd,
    cancelledAt: row.sub.cancelledAt?.toISOString() ?? null,
    createdAt: row.sub.createdAt.toISOString(),
    updatedAt: row.sub.updatedAt.toISOString(),
  };
}

export async function listSubscriptions(userId: string) {
  await expireSubscriptions();
  const ids = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .orderBy(desc(subscriptions.createdAt));
  return Promise.all(ids.map(({ id }) => formatMembership(id, userId)));
}

export async function getSubscription(userId: string, subscriptionId: string) {
  await expireSubscriptions();
  return formatMembership(subscriptionId, userId);
}

export async function startSubscription(userId: string, planId: string) {
  await expireSubscriptions();
  const [subscriber] = await db
    .select({ role: users.role, status: users.status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!subscriber || subscriber.role !== 'subscriber' || subscriber.status !== 'active')
    throw forbidden('An active subscriber account is required');
  const [row] = await db
    .select({
      plan: subscriptionPlans,
      creator: creatorProfiles,
      creatorUserId: users.id,
      creatorStatus: users.status,
      creatorRole: users.role,
    })
    .from(subscriptionPlans)
    .innerJoin(creatorProfiles, eq(creatorProfiles.id, subscriptionPlans.creatorId))
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(subscriptionPlans.id, planId))
    .limit(1);
  if (
    !row ||
    !row.plan.isActive ||
    row.creator.approvalStatus !== 'approved' ||
    row.creatorStatus !== 'active' ||
    row.creatorRole !== 'creator'
  )
    throw notFound('Active plan not found');
  if (row.creatorUserId === userId)
    throw forbidden('You cannot subscribe to your own creator account');
  const membershipId = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`${userId}:${row.creator.id}`}, 0))`,
    );
    const [existing] = await tx
      .select({ id: subscriptions.id, planId: subscriptions.planId, status: subscriptions.status })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, userId),
          eq(subscriptions.creatorId, row.creator.id),
          inArray(subscriptions.status, ['pending', 'active']),
        ),
      )
      .limit(1);
    if (existing?.status === 'active')
      throw conflict('You already have an active subscription to this creator');
    if (existing?.status === 'pending') {
      if (existing.planId !== row.plan.id)
        throw conflict(
          'You already have a pending membership to this creator. Complete or cancel it first.',
        );
      return existing.id;
    }
    const [created] = await tx
      .insert(subscriptions)
      .values({
        userId,
        planId: row.plan.id,
        creatorId: row.creator.id,
        planName: row.plan.name,
        planPrice: row.plan.price,
        planCurrency: row.plan.currency,
        planBillingInterval: row.plan.billingInterval,
        planDescription: row.plan.description,
        planBenefits: row.plan.benefits,
        status: 'pending',
      })
      .returning({ id: subscriptions.id });
    if (!created)
      throw new AppError(
        500,
        'SUBSCRIPTION_CREATE_FAILED',
        'Could not create the pending subscription',
      );
    return created.id;
  });
  return {
    ...(await formatMembership(membershipId, userId)),
    paymentRequired: true,
    message: 'Membership is pending verified payment. Premium access is not active.',
  };
}

export async function cancelSubscription(userId: string, subscriptionId: string) {
  await db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userId, userId)))
      .for('update');
    if (!sub) throw notFound('Subscription not found');
    if (sub.status === 'pending') {
      const [open] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.subscriptionId, subscriptionId), eq(payments.status, 'pending')))
        .limit(1);
      if (open) throw conflict('Wait for the outstanding payment before cancelling');
      await tx
        .update(subscriptions)
        .set({ status: 'cancelled', cancelledAt: new Date(), updatedAt: new Date() })
        .where(eq(subscriptions.id, sub.id));
    } else if (sub.status === 'active') {
      if (!sub.endDate || sub.endDate <= new Date()) {
        await tx
          .update(subscriptions)
          .set({ status: 'expired', updatedAt: new Date() })
          .where(eq(subscriptions.id, sub.id));
      } else if (!sub.cancelAtPeriodEnd) {
        await tx
          .update(subscriptions)
          .set({ cancelAtPeriodEnd: true, cancelledAt: new Date(), updatedAt: new Date() })
          .where(eq(subscriptions.id, sub.id));
      }
    }
  });
  return formatMembership(subscriptionId, userId);
}

export async function expireSubscriptions(now = new Date()) {
  return db
    .update(subscriptions)
    .set({ status: 'expired', updatedAt: now })
    .where(and(eq(subscriptions.status, 'active'), lte(subscriptions.endDate, now)))
    .returning({ id: subscriptions.id, userId: subscriptions.userId });
}

export type PaymentGateway = {
  initiate(input: {
    subscriptionId: string;
    amount: number;
    currency: 'XAF' | 'USD';
    operator: 'mtn' | 'orange';
    phoneNumber: string;
    idempotencyKey: string;
    isRenewal: boolean;
  }): Promise<{ providerReference: string }>;
  verify(
    providerReference: string,
    expected: { amount: number; currency: string },
  ): Promise<'pending' | 'success' | 'failed'>;
};

/** Fallback adapter used when Campay credentials are not configured. */
export const unavailablePaymentGateway: PaymentGateway = {
  async initiate() {
    throw new AppError(
      503,
      'PAYMENT_PROVIDER_UNAVAILABLE',
      'Payment provider integration is not configured. Your membership remains pending.',
    );
  },
  async verify() {
    throw new AppError(
      503,
      'PAYMENT_PROVIDER_UNAVAILABLE',
      'Payment verification is not configured. No membership has been activated.',
    );
  },
};

let customPaymentGateway: PaymentGateway | null = null;
/** Overrides the default payment gateway (useful in tests or custom provider setups). */
export function configureSubscriptionPaymentGateway(gateway: PaymentGateway | null): void {
  customPaymentGateway = gateway;
}

export function getActivePaymentGateway(): PaymentGateway {
  if (customPaymentGateway) return customPaymentGateway;
  return isCampayConfigured() ? campayPaymentGateway : unavailablePaymentGateway;
}

export async function initiatePayment(
  userId: string,
  input: {
    subscriptionId: string;
    operator: 'mtn' | 'orange';
    phoneNumber: string;
    idempotencyKey: string;
  },
  gateway: PaymentGateway = getActivePaymentGateway(),
  isRenewal = false,
) {
  return db.transaction(async (tx) => {
    // Lock the client key across subscriptions, then serialize attempts per membership.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${input.idempotencyKey}, 1))`,
    );
    await tx
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(and(eq(subscriptions.id, input.subscriptionId), eq(subscriptions.userId, userId)))
      .for('update');
    const [prior] = await tx
      .select({ payment: payments })
      .from(payments)
      .innerJoin(subscriptions, eq(subscriptions.id, payments.subscriptionId))
      .where(
        and(
          eq(payments.idempotencyKey, input.idempotencyKey),
          eq(payments.subscriptionId, input.subscriptionId),
          eq(subscriptions.userId, userId),
        ),
      )
      .limit(1);
    if (prior) {
      if (
        prior.payment.isRenewal !== isRenewal ||
        prior.payment.operator !== input.operator ||
        prior.payment.phoneNumber !== input.phoneNumber
      )
        throw conflict('Idempotency key was already used for a different payment operation');
      return prior.payment;
    }
    const [keyOwner] = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (keyOwner) throw conflict('Idempotency key is already used for another payment');
    const [payer] = await tx
      .select({ role: users.role, status: users.status })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!payer || payer.role !== 'subscriber' || payer.status !== 'active')
      throw forbidden('An active subscriber account is required');
    const [row] = await tx
      .select({
        sub: subscriptions,
        plan: subscriptionPlans,
        approvalStatus: creatorProfiles.approvalStatus,
        creatorStatus: paymentCreatorUsers.status,
        creatorRole: paymentCreatorUsers.role,
      })
      .from(subscriptions)
      .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
      .innerJoin(creatorProfiles, eq(creatorProfiles.id, subscriptions.creatorId))
      .innerJoin(paymentCreatorUsers, eq(paymentCreatorUsers.id, creatorProfiles.userId))
      .where(and(eq(subscriptions.id, input.subscriptionId), eq(subscriptions.userId, userId)))
      .limit(1);
    if (!row) throw notFound('Subscription not found');
    if (isRenewal ? !['active', 'expired'].includes(row.sub.status) : row.sub.status !== 'pending')
      throw conflict(
        isRenewal
          ? 'Only active or expired memberships can be renewed'
          : 'Only pending subscriptions can begin payment',
      );
    if (
      row.approvalStatus !== 'approved' ||
      row.creatorStatus !== 'active' ||
      row.creatorRole !== 'creator'
    )
      throw conflict('Creator is not currently approved for subscriptions');
    if (!row.plan.isActive) throw conflict('This creator plan is no longer available for payment');
    const amount = isRenewal ? row.plan.price : (row.sub.planPrice ?? row.plan.price);
    const currency = isRenewal ? row.plan.currency : (row.sub.planCurrency ?? row.plan.currency);
    const [open] = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.subscriptionId, input.subscriptionId), eq(payments.status, 'pending')))
      .limit(1);
    if (open) throw conflict('A payment is already pending for this membership');
    const provider = await gateway.initiate({
      subscriptionId: row.sub.id,
      amount,
      currency,
      operator: input.operator,
      phoneNumber: input.phoneNumber,
      idempotencyKey: input.idempotencyKey,
      isRenewal,
    });
    const [payment] = await tx
      .insert(payments)
      .values({
        subscriptionId: row.sub.id,
        amount,
        currency,
        operator: input.operator,
        phoneNumber: input.phoneNumber,
        providerReference: provider.providerReference,
        idempotencyKey: input.idempotencyKey,
        isRenewal,
        status: 'pending',
      })
      .returning();
    return payment;
  });
}

export async function renewSubscription(
  userId: string,
  subscriptionId: string,
  input: { operator: 'mtn' | 'orange'; phoneNumber: string; idempotencyKey: string },
  gateway: PaymentGateway = getActivePaymentGateway(),
) {
  return initiatePayment(userId, { subscriptionId, ...input }, gateway, true);
}

/**
 * Atomically finalizes a pending payment and activates/renews or marks the subscription failed.
 * Safe against duplicate concurrent callbacks/verifications (FR31, FR34).
 */
async function finalizePaymentResult(
  paymentRow: { id: string; subscriptionId: string; isRenewal: boolean },
  subscriptionUserId: string,
  plan: typeof subscriptionPlans.$inferSelect,
  result: 'success' | 'failed',
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [updated] = await tx
      .update(payments)
      .set({ status: result, confirmedAt: now })
      .where(and(eq(payments.id, paymentRow.id), eq(payments.status, 'pending')))
      .returning({ id: payments.id });

    if (!updated) return false;

    if (result === 'success') {
      const [current] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, paymentRow.subscriptionId))
        .for('update');
      const canActivate = paymentRow.isRenewal
        ? current?.status === 'active' || current?.status === 'expired'
        : current?.status === 'pending';
      if (!current || !canActivate)
        throw conflict('The membership is no longer available for payment activation');
      const interval = paymentRow.isRenewal
        ? plan.billingInterval
        : (current.planBillingInterval ?? 'monthly');
      const baseDate =
        paymentRow.isRenewal &&
        current.status === 'active' &&
        current.endDate &&
        current.endDate > now
          ? current.endDate
          : now;
      const endDate = addBillingInterval(baseDate, interval);
      const [activated] = await tx
        .update(subscriptions)
        .set({
          status: 'active',
          startDate: current.status === 'active' && current.startDate ? current.startDate : now,
          endDate,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          updatedAt: now,
          ...(paymentRow.isRenewal
            ? {
                planName: plan.name,
                planPrice: plan.price,
                planCurrency: plan.currency,
                planBillingInterval: plan.billingInterval,
                planDescription: plan.description,
                planBenefits: plan.benefits,
              }
            : {}),
        })
        .where(eq(subscriptions.id, paymentRow.subscriptionId))
        .returning({ id: subscriptions.id });
      if (!activated)
        throw conflict('The pending membership is no longer available for activation');

      await tx.insert(notifications).values({
        userId: subscriptionUserId,
        type: 'payment_result',
        message: `Payment confirmed for ${plan.name}. Your subscription is active until ${endDate.toLocaleDateString('en-GB')}.`,
      });
    } else {
      if (!paymentRow.isRenewal) {
        await tx
          .update(subscriptions)
          .set({ status: 'failed', updatedAt: now })
          .where(
            and(
              eq(subscriptions.id, paymentRow.subscriptionId),
              eq(subscriptions.status, 'pending'),
            ),
          );
      }
      await tx.insert(notifications).values({
        userId: subscriptionUserId,
        type: 'payment_result',
        message: `Payment failed for ${plan.name}. Please try again.`,
      });
    }

    return true;
  });
}

export async function verifyPayment(
  userId: string,
  paymentId: string,
  gateway: PaymentGateway = getActivePaymentGateway(),
) {
  const [payment] = await db
    .select({ payment: payments, subscription: subscriptions, plan: subscriptionPlans })
    .from(payments)
    .innerJoin(subscriptions, eq(subscriptions.id, payments.subscriptionId))
    .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
    .where(and(eq(payments.id, paymentId), eq(subscriptions.userId, userId)))
    .limit(1);
  if (!payment) throw notFound('Payment not found');
  if (payment.payment.status !== 'pending')
    return formatMembership(payment.subscription.id, userId);
  if (!payment.payment.providerReference) throw badRequest('Payment has no provider reference');
  const result = await gateway.verify(payment.payment.providerReference, payment.payment);
  if (result === 'pending') return formatMembership(payment.subscription.id, userId);
  await finalizePaymentResult(payment.payment, userId, payment.plan, result);
  return formatMembership(payment.subscription.id, userId);
}

/**
 * FR31 / FR34: process a verified Campay callback.
 * Re-queries Campay directly by providerReference, verifies amount/currency, and processes once.
 */
export async function handleCampayWebhook(
  reference: string,
  fetchStatus: (ref: string) => Promise<CampayTransactionStatus> = getTransactionStatus,
): Promise<{ processed: boolean; status: 'pending' | 'success' | 'failed' }> {
  const [row] = await db
    .select({ payment: payments, subscription: subscriptions, plan: subscriptionPlans })
    .from(payments)
    .innerJoin(subscriptions, eq(subscriptions.id, payments.subscriptionId))
    .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
    .where(eq(payments.providerReference, reference))
    .limit(1);

  if (!row) throw notFound(`Payment not found for provider reference ${reference}`);
  if (row.payment.status !== 'pending') {
    return { processed: false, status: row.payment.status };
  }

  const verified = await fetchStatus(reference);
  if (verified.reference !== reference) {
    throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Campay transaction reference did not match');
  }
  if (verified.status === 'PENDING') {
    return { processed: false, status: 'pending' };
  }
  if (
    Number(verified.amount) !== row.payment.amount ||
    verified.currency.toUpperCase() !== row.payment.currency.toUpperCase()
  ) {
    throw new AppError(
      400,
      'PAYMENT_AMOUNT_MISMATCH',
      'Verified transaction amount or currency did not match payment',
    );
  }

  const mappedStatus = verified.status === 'SUCCESSFUL' ? 'success' : 'failed';
  const processed = await finalizePaymentResult(
    row.payment,
    row.subscription.userId,
    row.plan,
    mappedStatus,
  );
  return { processed, status: mappedStatus };
}

/** FR33: list payment history for the authenticated user, newest first. */
export async function listUserPayments(userId: string) {
  const rows = await db
    .select({
      payment: payments,
      planName: sql<string>`coalesce(${subscriptions.planName}, ${subscriptionPlans.name})`,
      creatorName: creatorProfiles.displayName,
    })
    .from(payments)
    .innerJoin(subscriptions, eq(subscriptions.id, payments.subscriptionId))
    .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
    .leftJoin(
      creatorProfiles,
      eq(
        creatorProfiles.id,
        sql`coalesce(${subscriptions.creatorId}, ${subscriptionPlans.creatorId})`,
      ),
    )
    .where(eq(subscriptions.userId, userId))
    .orderBy(desc(payments.createdAt));

  return rows.map(({ payment, planName, creatorName }) => ({
    id: payment.id,
    subscriptionId: payment.subscriptionId,
    planName,
    creatorName: creatorName ?? null,
    amount: payment.amount,
    currency: payment.currency,
    operator: payment.operator,
    phoneNumber: payment.phoneNumber,
    providerReference: payment.providerReference,
    isRenewal: payment.isRenewal,
    status: payment.status,
    createdAt: payment.createdAt.toISOString(),
    confirmedAt: payment.confirmedAt?.toISOString() ?? null,
  }));
}
