import { Router } from 'express';
import { and, count, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../../db';
import { creatorProfiles, follows } from '../../db/schema';
import { badRequest, notFound, unauthorized } from '../../lib/errors';
import { todo } from '../../lib/not-implemented';
import { requireAuth, requireRole } from '../../middleware/auth';

/**
 * Mounted at the API root: paths below are complete.
 * Do not use router.use(requireAuth) here: it would also run for unrelated paths.
 */
export const socialRoutes: Router = Router();

socialRoutes.post('/creators/:id/follow', requireAuth, requireRole('subscriber'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const followerId = req.user.id;
  const creatorId = z.string().uuid().parse(req.params.id);
  const result = await db.transaction(async (tx) => {
    const [creator] = await tx.select({ id: creatorProfiles.id, userId: creatorProfiles.userId })
      .from(creatorProfiles).where(eq(creatorProfiles.id, creatorId)).for('update').limit(1);
    if (!creator) throw notFound('Creator not found');
    if (creator.userId === followerId) throw badRequest('You cannot follow your own creator profile');
    const [existing] = await tx.select({ followerId: follows.followerId }).from(follows)
      .where(and(eq(follows.followerId, followerId), eq(follows.creatorId, creatorId))).limit(1);
    let following: boolean;
    if (existing) {
      await tx.delete(follows).where(and(eq(follows.followerId, followerId), eq(follows.creatorId, creatorId)));
      following = false;
    } else {
      await tx.insert(follows).values({ followerId, creatorId }).onConflictDoNothing();
      following = true;
    }
    const [total] = await tx.select({ value: count() }).from(follows).where(eq(follows.creatorId, creatorId));
    return { following, followerCount: total?.value ?? 0 };
  });
  res.json(result);
});
socialRoutes.post('/posts/:id/like', requireAuth, todo('FR35 like or unlike'));
socialRoutes.post('/posts/:id/comments', requireAuth, todo('FR36 comment'));
socialRoutes.post('/posts/:id/save', requireAuth, todo('FR37 save to favourites'));
socialRoutes.post('/posts/:id/report', requireAuth, todo('FR40 report a post'));
