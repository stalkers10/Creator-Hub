import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

import { createApp } from '../../app';
import { db } from '../../db';
import { creatorProfiles, payments, subscriptions, users } from '../../db/schema';
import { signToken } from '../../lib/jwt';
import { createPlanSchema } from './subscriptions.schemas';
import {
  expireSubscriptions,
  initiatePayment,
  verifyPayment,
  type PaymentGateway,
} from './subscriptions.service';
import { getEntitledCreatorIds } from './subscription-access.service';

const describeWithDatabase = process.env.RUN_PROFILE_DB_TESTS === 'true' ? describe : describe.skip;
const app = createApp();
const creatorIdUser = randomUUID();
const otherCreatorIdUser = randomUUID();
const pendingCreatorIdUser = randomUUID();
const subscriberId = randomUUID();
const otherSubscriberId = randomUUID();
const adminId = randomUUID();
const creatorToken = signToken({ id: creatorIdUser, role: 'creator' });
const otherCreatorToken = signToken({ id: otherCreatorIdUser, role: 'creator' });
const pendingCreatorToken = signToken({ id: pendingCreatorIdUser, role: 'creator' });
const subscriberToken = signToken({ id: subscriberId, role: 'subscriber' });
const otherSubscriberToken = signToken({ id: otherSubscriberId, role: 'subscriber' });
const adminToken = signToken({ id: adminId, role: 'admin' });
let creatorId = '';
let pendingCreatorId = '';
let planId = '';
let membershipId = '';

describe('subscription plan input validation', () => {
  it('accepts XAF and USD plans with supported intervals and rejects invalid prices/currency', () => {
    const common = { name: 'Supporter', billingInterval: 'monthly', benefits: [] };
    expect(createPlanSchema.safeParse({ ...common, price: 2000, currency: 'XAF' }).success).toBe(
      true,
    );
    expect(
      createPlanSchema.safeParse({
        ...common,
        price: 499,
        currency: 'USD',
        billingInterval: 'yearly',
      }).success,
    ).toBe(true);
    expect(createPlanSchema.safeParse({ ...common, price: 0, currency: 'XAF' }).success).toBe(
      false,
    );
    expect(createPlanSchema.safeParse({ ...common, price: 100, currency: 'EUR' }).success).toBe(
      false,
    );
    expect(
      createPlanSchema.safeParse({
        ...common,
        price: 100,
        currency: 'XAF',
        billingInterval: 'weekly',
      }).success,
    ).toBe(false);
  });
});

describeWithDatabase('subscription plans, memberships, and verified access', () => {
  beforeAll(async () => {
    const passwordHash = await bcrypt.hash('Subscription-test-2026', 4);
    await db.insert(users).values([
      {
        id: creatorIdUser,
        name: 'Approved Creator',
        email: `sub-creator-${creatorIdUser}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: otherCreatorIdUser,
        name: 'Other Creator',
        email: `sub-other-creator-${otherCreatorIdUser}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: pendingCreatorIdUser,
        name: 'Pending Creator',
        email: `sub-pending-creator-${pendingCreatorIdUser}@example.com`,
        role: 'creator',
        passwordHash,
      },
      {
        id: subscriberId,
        name: 'Member One',
        email: `sub-member-${subscriberId}@example.com`,
        role: 'subscriber',
        passwordHash,
      },
      {
        id: otherSubscriberId,
        name: 'Member Two',
        email: `sub-member-${otherSubscriberId}@example.com`,
        role: 'subscriber',
        passwordHash,
      },
      {
        id: adminId,
        name: 'Subscription Admin',
        email: `sub-admin-${adminId}@example.com`,
        role: 'admin',
        passwordHash,
      },
    ]);
    const profiles = await db
      .insert(creatorProfiles)
      .values([
        { userId: creatorIdUser, displayName: 'Approved Creator', approvalStatus: 'approved' },
        { userId: otherCreatorIdUser, displayName: 'Other Creator', approvalStatus: 'approved' },
        { userId: pendingCreatorIdUser, displayName: 'Pending Creator' },
      ])
      .returning({ id: creatorProfiles.id });
    creatorId = profiles[0]!.id;
    pendingCreatorId = profiles[2]!.id;
  });

  afterAll(async () => {
    await db.delete(users).where(like(users.email, 'sub-member-%'));
    await db.delete(users).where(eq(users.id, adminId));
    await db.delete(users).where(eq(users.id, creatorIdUser));
    await db.delete(users).where(eq(users.id, otherCreatorIdUser));
    await db.delete(users).where(eq(users.id, pendingCreatorIdUser));
    await db.delete(users).where(like(users.email, 'sub-creator-%'));
    await db.delete(users).where(like(users.email, 'sub-other-creator-%'));
    await db.delete(users).where(like(users.email, 'sub-pending-creator-%'));
  });

  it('creates and manages plans only for approved owners; lists public active plans', async () => {
    const pending = await request(app)
      .post('/creator/plans')
      .set('Authorization', `Bearer ${pendingCreatorToken}`)
      .send({
        name: 'Pending plan',
        price: 1000,
        currency: 'XAF',
        billingInterval: 'monthly',
        benefits: [],
      });
    expect(pending.status).toBe(403);
    expect(
      (
        await request(app)
          .post('/posts')
          .set('Authorization', `Bearer ${pendingCreatorToken}`)
          .send({ type: 'text', textContent: 'Unapproved post' })
      ).status,
    ).toBe(403);

    const response = await request(app)
      .post('/creator/plans')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        name: 'Monthly club',
        description: 'Member access',
        price: 2500,
        currency: 'XAF',
        billingInterval: 'monthly',
        benefits: ['Members-only posts'],
      });
    expect(response.status).toBe(201);
    expect(response.body.plan).toMatchObject({
      name: 'Monthly club',
      price: 2500,
      currency: 'XAF',
      billingInterval: 'monthly',
      isActive: true,
    });
    planId = response.body.plan.id;

    const publicPlans = await request(app).get(`/creators/${creatorId}/plans`);
    expect(publicPlans.body.plans).toHaveLength(1);
    expect(
      (await request(app).get('/creator/plans').set('Authorization', `Bearer ${creatorToken}`)).body
        .plans[0],
    ).toMatchObject({ subscriberCount: 0, subscriptionCount: 0 });
    expect((await request(app).get(`/creators/${pendingCreatorId}/plans`)).body.plans).toEqual([]);
    expect(
      (
        await request(app)
          .patch(`/creator/plans/${planId}`)
          .set('Authorization', `Bearer ${otherCreatorToken}`)
          .send({ name: 'Hijack' })
      ).status,
    ).toBe(404);

    const edited = await request(app)
      .patch(`/creator/plans/${planId}`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ price: 3000, billingInterval: 'yearly' });
    expect(edited.status).toBe(200);
    expect(edited.body.plan).toMatchObject({
      price: 3000,
      billingInterval: 'yearly',
      durationDays: 365,
    });

    expect(
      (
        await request(app)
          .patch(`/admin/creators/${pendingCreatorId}/approval`)
          .set('Authorization', `Bearer ${creatorToken}`)
          .send({ approvalStatus: 'approved' })
      ).status,
    ).toBe(403);
    const approved = await request(app)
      .patch(`/admin/creators/${pendingCreatorId}/approval`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvalStatus: 'approved' });
    expect(approved.status).toBe(200);
    expect(approved.body.creator.approvalStatus).toBe('approved');
    expect(
      (
        await request(app)
          .post('/creator/plans')
          .set('Authorization', `Bearer ${pendingCreatorToken}`)
          .send({
            name: 'Approved plan',
            price: 1500,
            currency: 'XAF',
            billingInterval: 'monthly',
            benefits: [],
          })
      ).status,
    ).toBe(201);
  });

  it('creates pending memberships, prevents self/duplicate subscriptions, and protects records', async () => {
    const self = await request(app)
      .post('/subscriptions')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ planId });
    expect(self.status).toBe(403);
    const invalid = await request(app)
      .post('/subscriptions')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ planId: 'bad-id' });
    expect(invalid.status).toBe(400);

    const started = await request(app)
      .post('/subscriptions')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ planId });
    expect(started.status).toBe(202);
    expect(started.body.subscription).toMatchObject({ status: 'pending', paymentRequired: true });
    membershipId = started.body.subscription.id;
    const duplicate = await request(app)
      .post('/subscriptions')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ planId });
    expect(duplicate.body.subscription.id).toBe(membershipId);
    expect(
      (
        await request(app)
          .get(`/subscriptions/${membershipId}`)
          .set('Authorization', `Bearer ${otherSubscriberToken}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get('/subscriptions/me')
          .set('Authorization', `Bearer ${subscriberToken}`)
      ).body.subscriptions,
    ).toHaveLength(1);

    const payment = await request(app)
      .post('/payments')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({
        subscriptionId: membershipId,
        idempotencyKey: randomUUID(),
        operator: 'mtn',
        phoneNumber: '677000000',
      });
    expect(payment.status).toBe(503);
    expect(payment.body.error.code).toBe('PAYMENT_PROVIDER_UNAVAILABLE');
    expect(
      (await db.select().from(payments).where(eq(payments.subscriptionId, membershipId))).length,
    ).toBe(0);
    expect(
      (await db.select().from(subscriptions).where(eq(subscriptions.id, membershipId)))[0]?.status,
    ).toBe('pending');

    const cancel = await request(app)
      .patch(`/subscriptions/${membershipId}/cancel`)
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({});
    expect(cancel.body.subscription.status).toBe('cancelled');
  });

  it('activates only after successful verifier response, handles retries idempotently, and expires memberships', async () => {
    const started = await request(app)
      .post('/subscriptions')
      .set('Authorization', `Bearer ${otherSubscriberToken}`)
      .send({ planId });
    const nextMembershipId = started.body.subscription.id as string;
    const idempotencyKey = randomUUID();
    let initiateCalls = 0;
    let verifyCalls = 0;
    const verifiedGateway: PaymentGateway = {
      async initiate() {
        initiateCalls += 1;
        return { providerReference: `test-${randomUUID()}` };
      },
      async verify() {
        verifyCalls += 1;
        return 'success';
      },
    };
    const payment = await initiatePayment(
      otherSubscriberId,
      {
        subscriptionId: nextMembershipId,
        operator: 'mtn',
        phoneNumber: '677000001',
        idempotencyKey,
      },
      verifiedGateway,
    );
    const paymentRetry = await initiatePayment(
      otherSubscriberId,
      {
        subscriptionId: nextMembershipId,
        operator: 'mtn',
        phoneNumber: '677000001',
        idempotencyKey,
      },
      verifiedGateway,
    );
    expect(paymentRetry?.id).toBe(payment?.id);
    expect(initiateCalls).toBe(1);
    expect(
      (
        await request(app)
          .post(`/payments/${payment!.id}/verify`)
          .set('Authorization', `Bearer ${subscriberToken}`)
      ).status,
    ).toBe(404);
    const unconfiguredVerify = await request(app)
      .post(`/payments/${payment!.id}/verify`)
      .set('Authorization', `Bearer ${otherSubscriberToken}`);
    expect(unconfiguredVerify.status).toBe(503);
    expect(
      (
        await db
          .select({ status: subscriptions.status })
          .from(subscriptions)
          .where(eq(subscriptions.id, nextMembershipId))
      )[0]?.status,
    ).toBe('pending');
    const activated = await verifyPayment(otherSubscriberId, payment!.id, verifiedGateway);
    expect(activated.status).toBe('active');
    expect(activated.startDate).toBeTruthy();
    expect(activated.endDate).toBeTruthy();
    expect((await getEntitledCreatorIds(otherSubscriberId, [creatorId])).has(creatorId)).toBe(true);
    const endBeforeUnconfiguredRenewal = activated.endDate;
    const unconfiguredRenewal = await request(app)
      .post(`/subscriptions/${nextMembershipId}/renew`)
      .set('Authorization', `Bearer ${otherSubscriberToken}`)
      .send({ idempotencyKey: randomUUID(), operator: 'mtn', phoneNumber: '677000001' });
    expect(unconfiguredRenewal.status).toBe(503);
    expect(
      (
        await db
          .select({ endDate: subscriptions.endDate })
          .from(subscriptions)
          .where(eq(subscriptions.id, nextMembershipId))
      )[0]?.endDate?.toISOString(),
    ).toBe(endBeforeUnconfiguredRenewal);
    await request(app)
      .patch(`/creator/plans/${planId}`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ isActive: false });
    expect((await getEntitledCreatorIds(otherSubscriberId, [creatorId])).has(creatorId)).toBe(true);
    await request(app)
      .patch(`/creator/plans/${planId}`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ isActive: true });
    const retry = await verifyPayment(otherSubscriberId, payment!.id, verifiedGateway);
    expect(retry.status).toBe('active');
    expect(verifyCalls).toBe(1);

    const priorEnd = new Date(retry.endDate!).getTime();
    const renewalKey = randomUUID();
    const renewalPayment = await initiatePayment(
      otherSubscriberId,
      {
        subscriptionId: nextMembershipId,
        operator: 'mtn',
        phoneNumber: '677000001',
        idempotencyKey: renewalKey,
      },
      verifiedGateway,
      true,
    );
    const renewalRetry = await initiatePayment(
      otherSubscriberId,
      {
        subscriptionId: nextMembershipId,
        operator: 'mtn',
        phoneNumber: '677000001',
        idempotencyKey: renewalKey,
      },
      verifiedGateway,
      true,
    );
    expect(renewalRetry?.id).toBe(renewalPayment?.id);
    const renewed = await verifyPayment(otherSubscriberId, renewalPayment!.id, verifiedGateway);
    expect(renewed.status).toBe('active');
    expect(new Date(renewed.endDate!).getTime()).toBeGreaterThan(priorEnd);
    expect(initiateCalls).toBe(2);

    const duplicateActive = await request(app)
      .post('/subscriptions')
      .set('Authorization', `Bearer ${otherSubscriberToken}`)
      .send({ planId });
    expect(duplicateActive.status).toBe(409);
    const cancelled = await request(app)
      .patch(`/subscriptions/${nextMembershipId}/cancel`)
      .set('Authorization', `Bearer ${otherSubscriberToken}`)
      .send({});
    expect(cancelled.body.subscription.status).toBe('active');
    expect(cancelled.body.subscription.cancelAtPeriodEnd).toBe(true);
    expect((await getEntitledCreatorIds(otherSubscriberId, [creatorId])).has(creatorId)).toBe(true);

    await db
      .update(subscriptions)
      .set({ endDate: new Date(Date.now() - 1000) })
      .where(eq(subscriptions.id, nextMembershipId));
    await expireSubscriptions();
    expect(
      (
        await db
          .select({ status: subscriptions.status })
          .from(subscriptions)
          .where(eq(subscriptions.id, nextMembershipId))
      )[0]?.status,
    ).toBe('expired');
    expect((await getEntitledCreatorIds(otherSubscriberId, [creatorId])).has(creatorId)).toBe(
      false,
    );

    const retrySubscription = await request(app)
      .post('/subscriptions')
      .set('Authorization', `Bearer ${subscriberToken}`)
      .send({ planId });
    const retryId = retrySubscription.body.subscription.id as string;
    const [failedPayment] = await db
      .insert(payments)
      .values({
        subscriptionId: retryId,
        amount: 3000,
        currency: 'XAF',
        operator: 'orange',
        phoneNumber: '677000002',
        providerReference: `failed-${randomUUID()}`,
        idempotencyKey: randomUUID(),
        status: 'pending',
      })
      .returning();
    const declinedGateway: PaymentGateway = {
      async initiate() {
        throw new Error('initiate not used');
      },
      async verify() {
        return 'failed';
      },
    };
    expect((await verifyPayment(subscriberId, failedPayment!.id, declinedGateway)).status).toBe(
      'failed',
    );
    expect((await getEntitledCreatorIds(subscriberId, [creatorId])).has(creatorId)).toBe(false);
  });

  it('retains plans with history, deactivates safely, and deletes unused plans', async () => {
    const blockedDelete = await request(app)
      .delete(`/creator/plans/${planId}`)
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(blockedDelete.status).toBe(409);
    const disabled = await request(app)
      .patch(`/creator/plans/${planId}`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ isActive: false });
    expect(disabled.status).toBe(200);
    expect((await request(app).get(`/creators/${creatorId}/plans`)).body.plans).toEqual([]);
    expect(
      (
        await request(app)
          .post('/subscriptions')
          .set('Authorization', `Bearer ${subscriberToken}`)
          .send({ planId })
      ).status,
    ).toBe(404);

    const temporary = await request(app)
      .post('/creator/plans')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        name: 'Unused',
        price: 499,
        currency: 'USD',
        billingInterval: 'yearly',
        benefits: [],
      });
    expect(temporary.body.plan.currency).toBe('USD');
    expect(
      (
        await request(app)
          .delete(`/creator/plans/${temporary.body.plan.id}`)
          .set('Authorization', `Bearer ${creatorToken}`)
      ).status,
    ).toBe(204);
  });
});
