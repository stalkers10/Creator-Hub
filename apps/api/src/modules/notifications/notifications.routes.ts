import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../../db';
import { notifications } from '../../db/schema';
import { notFound, unauthorized } from '../../lib/errors';
import { requireAuth } from '../../middleware/auth';

export const notificationsRoutes: Router = Router();
const idParamsSchema = z.object({ id: z.string().uuid() });

notificationsRoutes.use(requireAuth);

notificationsRoutes.get('/', async (req, res) => {
  if (!req.user) throw unauthorized();
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, req.user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(50);

  res.json({
    notifications: rows.map((row) => ({
      id: row.id,
      type: row.type,
      message: row.message,
      createdAt: row.createdAt.toISOString(),
      isRead: row.isRead,
      creator: null,
      postId: row.postId,
      actorId: row.actorId,
    })),
  });
});

notificationsRoutes.patch('/read-all', async (req, res) => {
  if (!req.user) throw unauthorized();
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.userId, req.user.id), eq(notifications.isRead, false)));
  res.status(204).end();
});
notificationsRoutes.patch('/:id/read', async (req, res) => {
  if (!req.user) throw unauthorized();
  const { id } = idParamsSchema.parse(req.params);
  const [updated] = await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, id), eq(notifications.userId, req.user.id)))
    .returning();
  if (!updated) throw notFound('Notification not found');
  res.status(204).end();
});
