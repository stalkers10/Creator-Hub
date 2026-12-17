import { Router } from 'express';
import { PAYMENT_OPERATORS } from '@content-platform/shared';
import { z } from 'zod';

import { todo } from '../../lib/not-implemented';
import { unauthorized } from '../../lib/errors';
import { requireAuth, requireRole } from '../../middleware/auth';
import { initiatePayment, verifyPayment } from '../subscriptions/subscriptions.service';

export const paymentsRoutes: Router = Router();

const initiateSchema = z.object({
  subscriptionId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  operator: z.enum(PAYMENT_OPERATORS),
  phoneNumber: z.string().trim().regex(/^\+?[0-9 ()-]{8,20}$/),
}).strict();
const paymentIdSchema = z.object({ id: z.string().uuid() });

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

// A provider callback is deliberately unavailable until Module 06 configures an adapter.
paymentsRoutes.post('/webhook/campay', todo('verified provider webhook adapter'));
paymentsRoutes.get('/me', requireAuth, todo('payment history'));
