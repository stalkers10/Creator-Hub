import { env } from '../../config/env';
import { getTransactionStatus, initiateCollection } from '../../lib/campay';
import { AppError, badRequest } from '../../lib/errors';
import type { PaymentGateway } from '../subscriptions/subscriptions.service';

/** True when Campay credentials are present in environment configuration. */
export function isCampayConfigured(): boolean {
  return Boolean(
    env.CAMPAY_PERMANENT_ACCESS_TOKEN?.trim() ||
    (env.CAMPAY_APP_USERNAME?.trim() && env.CAMPAY_APP_PASSWORD?.trim()),
  );
}

/**
 * FR30–FR32: Campay adapter for subscription payments and renewals.
 * Translates provider errors into safe AppError responses.
 */
export const campayPaymentGateway: PaymentGateway = {
  async initiate(input) {
    if (input.currency !== 'XAF') {
      throw badRequest('Campay mobile money payments only support XAF plans');
    }

    try {
      const result = await initiateCollection({
        amount: input.amount,
        currency: 'XAF',
        operator: input.operator,
        phoneNumber: input.phoneNumber,
        externalRef: input.idempotencyKey,
        description: input.isRenewal
          ? 'CreatorHub subscription renewal'
          : 'CreatorHub subscription',
      });
      return { providerReference: result.reference };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Could not initiate payment with Campay');
    }
  },

  async verify(providerReference, expected) {
    let status;
    try {
      status = await getTransactionStatus(providerReference);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        502,
        'PAYMENT_PROVIDER_ERROR',
        'Could not verify transaction status with Campay',
      );
    }

    if (status.reference !== providerReference) {
      throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Campay transaction reference mismatch');
    }
    if (status.status === 'SUCCESSFUL') {
      if (
        Number(status.amount) !== expected.amount ||
        status.currency?.toUpperCase() !== expected.currency.toUpperCase()
      )
        throw new AppError(
          400,
          'PAYMENT_AMOUNT_MISMATCH',
          'Verified amount or currency does not match payment',
        );
      return 'success';
    }
    if (status.status === 'FAILED') return 'failed';
    return 'pending';
  },
};
