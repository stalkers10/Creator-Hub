import { z } from 'zod';

/** Kept for compatibility. Only server timestamps advance the quota. */
export const heartbeatSchema = z.object({
  elapsed: z.number().int().positive().max(3600),
});

export type HeartbeatInput = z.infer<typeof heartbeatSchema>;
