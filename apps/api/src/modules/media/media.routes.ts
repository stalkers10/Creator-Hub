import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';

import { env } from '../../config/env';
import { requireAuth, requireRole } from '../../middleware/auth';
import { AppError, unauthorized } from '../../lib/errors';
import { z } from 'zod';
import { requireActiveCreator } from '../posts/posts.service';

export const mediaRoutes: Router = Router();

async function createPostUploadSignature(userId: string, mediaType: 'image' | 'video') {
  await requireActiveCreator(userId);
  const {
    CLOUDINARY_CLOUD_NAME: cloudName,
    CLOUDINARY_API_KEY: apiKey,
    CLOUDINARY_API_SECRET: secret,
  } = env;
  if (!cloudName || !apiKey || !secret)
    throw new AppError(503, 'MEDIA_NOT_CONFIGURED', 'Content uploads are not configured.');
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `creator_posts/${userId}/${randomUUID()}`;
  const allowedFormats = mediaType === 'image' ? 'jpg,jpeg,png,webp' : 'mp4,mov,webm';
  const maxFileSize = mediaType === 'image' ? 15 * 1024 * 1024 : 100 * 1024 * 1024;
  const type = 'authenticated';
  const signature = createHash('sha1')
    .update(
      `allowed_formats=${allowedFormats}&max_file_size=${maxFileSize}&public_id=${publicId}&timestamp=${timestamp}&type=${type}${secret}`,
    )
    .digest('hex');
  return {
    cloudName,
    apiKey,
    timestamp,
    publicId,
    signature,
    allowedFormats,
    maxFileSize,
    type,
    resourceType: mediaType,
  };
}

mediaRoutes.post('/signature', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = z
    .object({ mediaType: z.enum(['image', 'video']).default('image') })
    .strict()
    .parse(req.body ?? {});
  res.json(await createPostUploadSignature(req.user.id, input.mediaType));
});

mediaRoutes.post('/posts/signature', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = z
    .object({ mediaType: z.enum(['image', 'video']) })
    .strict()
    .parse(req.body);
  res.json(await createPostUploadSignature(req.user.id, input.mediaType));
});
mediaRoutes.post('/profile-picture/signature', requireAuth, (req, res) => {
  if (!req.user) throw unauthorized();
  const {
    CLOUDINARY_CLOUD_NAME: cloudName,
    CLOUDINARY_API_KEY: apiKey,
    CLOUDINARY_API_SECRET: secret,
  } = env;
  if (!cloudName || !apiKey || !secret) {
    throw new AppError(503, 'MEDIA_NOT_CONFIGURED', 'Profile photo uploads are not configured.');
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `user_profiles/${req.user.id}/${randomUUID()}`;
  const allowedFormats = 'jpg,png,webp';
  const maxFileSize = 5 * 1024 * 1024;
  const signature = createHash('sha1')
    .update(
      `allowed_formats=${allowedFormats}&max_file_size=${maxFileSize}&public_id=${publicId}&timestamp=${timestamp}${secret}`,
    )
    .digest('hex');
  res.json({ cloudName, apiKey, timestamp, publicId, signature, allowedFormats, maxFileSize });
});

mediaRoutes.post('/creator-cover/signature', requireAuth, requireRole('creator'), (req, res) => {
  const {
    CLOUDINARY_CLOUD_NAME: cloudName,
    CLOUDINARY_API_KEY: apiKey,
    CLOUDINARY_API_SECRET: secret,
  } = env;
  if (!cloudName || !apiKey || !secret)
    throw new AppError(503, 'MEDIA_NOT_CONFIGURED', 'Cover image uploads are not configured.');
  if (!req.user) throw unauthorized();
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `creator_covers/${req.user.id}/${randomUUID()}`;
  const allowedFormats = 'jpg,png,webp';
  const maxFileSize = 5 * 1024 * 1024;
  const signature = createHash('sha1')
    .update(
      `allowed_formats=${allowedFormats}&max_file_size=${maxFileSize}&public_id=${publicId}&timestamp=${timestamp}${secret}`,
    )
    .digest('hex');
  res.json({ cloudName, apiKey, timestamp, publicId, signature, allowedFormats, maxFileSize });
});
