import { z } from 'zod';
import { POST_TYPES } from '@content-platform/shared';

export const postIdParamsSchema = z.object({ id: z.string().uuid() }).strict();
export const creatorIdParamsSchema = z.object({ creatorId: z.string().uuid() }).strict();

const postFields = {
  type: z.enum(POST_TYPES),
  caption: z.string().trim().max(500).nullable().optional(),
  textContent: z.string().trim().max(20_000).nullable().optional(),
  isPremium: z.boolean().default(false),
  mediaPublicId: z.string().trim().min(1).max(300).optional(),
};

export const createPostSchema = z
  .object(postFields)
  .strict()
  .superRefine((value, ctx) => {
    if (value.type === 'text' && !value.textContent?.trim())
      ctx.addIssue({ code: 'custom', path: ['textContent'], message: 'Text posts need content.' });
    if (value.type !== 'text' && !value.mediaPublicId)
      ctx.addIssue({
        code: 'custom',
        path: ['mediaPublicId'],
        message: 'Upload media before publishing.',
      });
    if (value.type === 'text' && value.mediaPublicId)
      ctx.addIssue({
        code: 'custom',
        path: ['mediaPublicId'],
        message: 'Text posts cannot include media.',
      });
  });

export const updatePostSchema = z
  .object({
    caption: z.string().trim().max(500).nullable().optional(),
    textContent: z.string().trim().max(20_000).nullable().optional(),
    isPremium: z.boolean().optional(),
    mediaPublicId: z.string().trim().min(1).max(300).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const listPostsQuerySchema = z
  .object({
    creatorId: z.string().uuid().optional(),
    following: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type CreatePostInput = z.infer<typeof createPostSchema>;
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
