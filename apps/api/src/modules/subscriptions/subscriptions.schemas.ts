import { z } from 'zod';

const planBase = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).nullable().optional(),
  price: z.number().int().positive().max(100_000_000),
  currency: z.enum(['XAF', 'USD']),
  billingInterval: z.enum(['monthly', 'yearly']),
  benefits: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
  isActive: z.boolean().optional(),
});

export const createPlanSchema = planBase.strict();
export const updatePlanSchema = planBase
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export const createSubscriptionSchema = z.object({ planId: z.string().uuid() }).strict();
export const uuidParamsSchema = z.object({ id: z.string().uuid() });
export const creatorPlansParamsSchema = z.object({ creatorId: z.string().uuid() });
