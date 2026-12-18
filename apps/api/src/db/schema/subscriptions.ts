import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { SUBSCRIPTION_STATUSES } from '@content-platform/shared';

import { creatorProfiles, users } from './users';

export const subscriptionStatus = pgEnum('subscription_status', SUBSCRIPTION_STATUSES);
export const planCurrency = pgEnum('plan_currency', ['XAF', 'USD']);
export const billingInterval = pgEnum('billing_interval', ['monthly', 'yearly']);

/** Configurable plans (spec FR22): change durations and prices without touching the code. */
export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    durationDays: integer('duration_days').notNull(),
    priceXaf: integer('price_xaf').notNull(),
    /** Whole XAF units or USD cents; kept separate from legacy price_xaf for currency-safe plans. */
    price: integer('price').notNull().default(1),
    currency: planCurrency('currency').notNull().default('XAF'),
    billingInterval: billingInterval('billing_interval').notNull().default('monthly'),
    description: text('description'),
    benefits: jsonb('benefits').$type<string[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    creatorId: uuid('creator_id').references(() => creatorProfiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('subscription_plans_creator_idx').on(t.creatorId),
    index('subscription_plans_creator_active_idx').on(t.creatorId, t.isActive),
    check('subscription_plans_price_positive_check', sql`${t.price} > 0`),
  ],
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id')
      .notNull()
      .references(() => subscriptionPlans.id),
    creatorId: uuid('creator_id').references(() => creatorProfiles.id, { onDelete: 'set null' }),
    planName: text('plan_name'),
    planPrice: integer('plan_price'),
    planCurrency: planCurrency('plan_currency'),
    planBillingInterval: billingInterval('plan_billing_interval'),
    planDescription: text('plan_description'),
    planBenefits: jsonb('plan_benefits').$type<string[]>(),
    status: subscriptionStatus('status').notNull().default('pending'),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    startDate: timestamp('start_date', { withTimezone: true }),
    endDate: timestamp('end_date', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('subscriptions_user_created_idx').on(t.userId, t.createdAt),
    index('subscriptions_creator_status_idx').on(t.creatorId, t.status),
    index('subscriptions_user_creator_status_idx').on(t.userId, t.creatorId, t.status),
  ],
);

export type SubscriptionPlan = typeof subscriptionPlans.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
