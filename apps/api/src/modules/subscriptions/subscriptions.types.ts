import type { z } from 'zod';
import type { createPlanSchema, updatePlanSchema } from './subscriptions.schemas';

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
