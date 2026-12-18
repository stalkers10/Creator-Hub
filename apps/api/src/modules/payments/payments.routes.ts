import { Router } from 'express';
import { PAYMENT_OPERATORS } from '@content-platform/shared';
import { z } from 'zod';

import { env } from '../../config/env';
import { verifyWebhookSignature } from '../../lib/campay';
import { AppError, unauthorized } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  handleCampayWebhook,
  initiatePayment,
  listUserPayments,
  verifyPayment,
} from '../subscriptions/subscriptions.service';

export const paymentsRoutes: Router = Router();

const initiateSchema = z
  .object({
    subscriptionId: z.string().uuid(),
    idempotencyKey: z.string().uuid(),
    operator: z.enum(PAYMENT_OPERATORS),
    phoneNumber: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{8,20}$/),
  })
  .strict();
const paymentIdSchema = z.object({ id: z.string().uuid() });
const campayWebhookSchema = z
  .object({
    reference: z.string().trim().min(1),
    signature: z.string().trim().min(1).optional(),
  })
  .passthrough();

paymentsRoutes.post('/', requireAuth, requireRole('subscriber'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = initiateSchema.parse(req.body);
  res.status(202).json({ payment: await initiatePayment(req.user.id, input) });
});

paymentsRoutes.post('/:id/verify', requireAuth, requireRole('subscriber'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const { id } = paymentIdSchema.parse(req.params);
  res.json({ subscription: await verifyPayment(req.user.id, id) });
});

/** FR31 / FR34: Campay webhook callback. */
paymentsRoutes.post('/webhook/campay', async (req, res) => {
  if (!env.CAMPAY_WEBHOOK_KEY) {
    throw new AppError(
      503,
      'PAYMENT_PROVIDER_UNAVAILABLE',
      'Campay webhook verification key is not configured',
    );
  }

  const body = campayWebhookSchema.parse(req.body);
  if (!verifyWebhookSignature(body.signature)) {
    logger.warn({ ip: req.ip }, 'Campay webhook rejected: invalid signature');
    throw unauthorized('Invalid webhook signature');
  }

  const result = await handleCampayWebhook(body.reference);
  res.status(200).json(result);
});

/** FR33: list payment history for the authenticated user. */
paymentsRoutes.get('/me', requireAuth, async (req, res) => {
  if (!req.user) throw unauthorized();
  res.json({ payments: await listUserPayments(req.user.id) });
});
