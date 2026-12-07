import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../../db';
import { creatorProfiles, users } from '../../db/schema';
import { todo } from '../../lib/not-implemented';
import { notFound } from '../../lib/errors';
import { requireAdmin, requireAuth } from '../../middleware/auth';

export const adminRoutes: Router = Router();

adminRoutes.use(requireAuth, requireAdmin);

adminRoutes.get('/dashboard', todo('FR43 platform statistics'));
adminRoutes.get('/reports', todo('FR41 list reports'));
adminRoutes.patch('/posts/:id/moderate', todo('FR41 moderate a post'));
adminRoutes.get('/users', todo('FR42 list users'));
adminRoutes.patch('/users/:id', todo('FR42 suspend or ban a user'));
adminRoutes.get('/transactions', todo('FR43 list payments'));
adminRoutes.get('/creators/pending', async (_req, res) => {
  const creators = await db.select({ id: creatorProfiles.id, userId: users.id, displayName: creatorProfiles.displayName,
    username: users.username, createdAt: creatorProfiles.createdAt })
    .from(creatorProfiles).innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(creatorProfiles.approvalStatus, 'pending')).orderBy(desc(creatorProfiles.createdAt));
  res.json({ creators });
});
adminRoutes.patch('/creators/:id/approval', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const { approvalStatus } = z.object({ approvalStatus: z.enum(['approved', 'rejected']) }).strict().parse(req.body);
  const [creator] = await db.update(creatorProfiles).set({ approvalStatus })
    .where(eq(creatorProfiles.id, id)).returning({ id: creatorProfiles.id, approvalStatus: creatorProfiles.approvalStatus });
  if (!creator) throw notFound('Creator profile not found');
  res.json({ creator });
});
