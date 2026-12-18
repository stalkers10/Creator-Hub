import { Router, type RequestHandler } from 'express';
import { PAYMENT_OPERATORS } from '@content-platform/shared';
import { z } from 'zod';

import { badRequest, unauthorized } from '../../lib/errors';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createPlanSchema,
  createSubscriptionSchema,
  creatorPlansParamsSchema,
  updatePlanSchema,
  uuidParamsSchema,
} from './subscriptions.schemas';
import {
  cancelSubscription,
  createPlan,
  deletePlan,
  getSubscription,
  listActivePlans,
  listCreatorPlans,
  listManagedPlans,
  listSubscriptions,
  renewSubscription,
  startSubscription,
  updatePlan,
} from './subscriptions.service';

/** Mounted at the API root: paths below are complete. */
export const subscriptionsRoutes: Router = Router();

subscriptionsRoutes.get('/plans', async (_req, res) => {
  res.json({ plans: await listActivePlans() });
});

subscriptionsRoutes.get('/creators/:creatorId/plans', async (req, res) => {
  const { creatorId } = creatorPlansParamsSchema.parse(req.params);
  res.json({ plans: await listCreatorPlans(creatorId) });
});

subscriptionsRoutes.get('/creator/plans', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  res.json({ plans: await listManagedPlans(req.user.id) });
});

subscriptionsRoutes.post(
  '/creator/plans',
  requireAuth,
  requireRole('creator'),
  async (req, res) => {
    if (!req.user) throw unauthorized();
    res.status(201).json({ plan: await createPlan(req.user.id, createPlanSchema.parse(req.body)) });
  },
);

subscriptionsRoutes.patch(
  '/creator/plans/:planId',
  requireAuth,
  requireRole('creator'),
  async (req, res) => {
    if (!req.user) throw unauthorized();
    const { id: planId } = uuidParamsSchema.parse({ id: req.params.planId });
    res.json({ plan: await updatePlan(req.user.id, planId, updatePlanSchema.parse(req.body)) });
  },
);

subscriptionsRoutes.delete(
  '/creator/plans/:planId',
  requireAuth,
  requireRole('creator'),
  async (req, res) => {
    if (!req.user) throw unauthorized();
    const { id: planId } = uuidParamsSchema.parse({ id: req.params.planId });
    await deletePlan(req.user.id, planId);
    res.status(204).end();
  },
);

subscriptionsRoutes.post(
  '/subscriptions',
  requireAuth,
  requireRole('subscriber'),
  async (req, res) => {
    if (!req.user) throw unauthorized();
    const { planId } = createSubscriptionSchema.parse(req.body);
    res.status(202).json({ subscription: await startSubscription(req.user.id, planId) });
  },
);

subscriptionsRoutes.get(
  '/subscriptions/me',
  requireAuth,
  requireRole('subscriber'),
  async (req, res) => {
    if (!req.user) throw unauthorized();
    res.json({ subscriptions: await listSubscriptions(req.user.id) });
  },
);

subscriptionsRoutes.get(
  '/subscriptions/:id',
  requireAuth,
  requireRole('subscriber'),
  async (req, res) => {
    if (!req.user) throw unauthorized();
    const { id } = uuidParamsSchema.parse(req.params);
    res.json({ subscription: await getSubscription(req.user.id, id) });
  },
);

subscriptionsRoutes.post(
  '/subscriptions/:id/renew',
  requireAuth,
  requireRole('subscriber'),
  async (req, res) => {
    if (!req.user) throw unauthorized();
    const { id } = uuidParamsSchema.parse(req.params);
    const input = z
      .object({
        idempotencyKey: z.string().uuid(),
        operator: z.enum(PAYMENT_OPERATORS),
        phoneNumber: z
          .string()
          .trim()
          .regex(/^\+?[0-9 ()-]{8,20}$/),
      })
      .strict()
      .parse(req.body);
    res.status(202).json({ payment: await renewSubscription(req.user.id, id, input) });
  },
);

const handleCancelSubscription: RequestHandler = async (req, res) => {
  if (!req.user) throw unauthorized();
  const { id } = uuidParamsSchema.parse(req.params);
  if (Object.keys(req.body ?? {}).length)
    throw badRequest('Cancellation does not accept a request body');
  res.json({ subscription: await cancelSubscription(req.user.id, id) });
};

subscriptionsRoutes.patch(
  '/subscriptions/:id/cancel',
  requireAuth,
  requireRole('subscriber'),
  handleCancelSubscription,
);
subscriptionsRoutes.post(
  '/subscriptions/:id/cancel',
  requireAuth,
  requireRole('subscriber'),
  handleCancelSubscription,
);
