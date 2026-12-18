import { z } from 'zod';

import { passwordValue } from '../auth/auth.schemas';

export const userIdParamsSchema = z.object({ id: z.string().uuid() }).strict();

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{3,30}$/)
      .nullable()
      .optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    profilePicturePublicId: z.string().trim().min(1).max(300).optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'At least one profile field is required');

export const updatePreferencesSchema = z
  .object({
    pushNotifications: z.boolean().optional(),
    emailUpdates: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'At least one preference is required');

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: passwordValue,
  })
  .strict();

export const creatorModeSchema = z
  .object({
    enable: z.boolean(),
    displayName: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type CreatorModeInput = z.infer<typeof creatorModeSchema>;
