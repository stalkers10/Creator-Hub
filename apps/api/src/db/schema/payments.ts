import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { PAYMENT_OPERATORS, PAYMENT_STATUSES } from '@content-platform/shared';

import { subscriptions } from './subscriptions';

export const paymentStatus = pgEnum('payment_status', PAYMENT_STATUSES);
export const paymentOperator = pgEnum('payment_operator', PAYMENT_OPERATORS);

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => subscriptions.id, { onDelete: 'cascade' }),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull().default('XAF'),
    operator: paymentOperator('operator').notNull(),
    phoneNumber: text('phone_number').notNull(),
    /** Campay transaction reference. Unique: each transaction is processed only once (FR34). */
    providerReference: text('provider_reference').unique(),
    idempotencyKey: text('idempotency_key'),
    isRenewal: boolean('is_renewal').notNull().default(false),
    status: paymentStatus('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('payments_idempotency_key_idx').on(t.idempotencyKey),
    index('payments_subscription_created_idx').on(t.subscriptionId, t.createdAt),
  ],
);

export type Payment = typeof payments.$inferSelect;
