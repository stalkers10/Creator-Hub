import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';

import { env } from '../../config/env';
import { todo } from '../../lib/not-implemented';
import { requireAuth, requireRole } from '../../middleware/auth';
import { AppError, unauthorized } from '../../lib/errors';

export const mediaRoutes: Router = Router();

mediaRoutes.post('/signature', requireAuth, requireRole('creator'), todo('signed Cloudinary upload parameters'));
mediaRoutes.post('/profile-picture/signature', requireAuth, (req, res) => {
  if (!req.user) throw unauthorized();
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: secret } = env;
  if (!cloudName || !apiKey || !secret) {
    throw new AppError(503, 'MEDIA_NOT_CONFIGURED', 'Profile photo uploads are not configured.');
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `user_profiles/${req.user.id}/${randomUUID()}`;
  const signature = createHash('sha1')
    .update(`public_id=${publicId}&timestamp=${timestamp}${secret}`)
    .digest('hex');
  res.json({ cloudName, apiKey, timestamp, publicId, signature });
});
