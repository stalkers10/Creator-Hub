import { createHmac, randomInt } from 'node:crypto';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../config/env';
import { db } from '../../db';
import { emailVerifications as codes, users } from '../../db/schema';
import { requireAuth } from '../../middleware/auth';
import { sendVerificationEmail } from '../../lib/email.service';
import { AppError, badRequest, unauthorized } from '../../lib/errors';

export const verificationRoutes: Router = Router();
verificationRoutes.use(requireAuth);
function digest(id: string, code: string) {
  return createHmac('sha256', env.JWT_SECRET)
    .update(id + ':' + code)
    .digest('hex');
}

verificationRoutes.get('/', async (req, res) => {
  const [row] = await db
    .select({ at: codes.verifiedAt, email: codes.email, current: users.email })
    .from(users)
    .leftJoin(codes, eq(users.id, codes.userId))
    .where(eq(users.id, req.user!.id));
  res.json({ verified: !!row?.at && row.email === row.current });
});

verificationRoutes.post('/:action', async (req, res) => {
  const action = z.enum(['send', 'confirm']).parse(req.params.action);
  const id = req.user!.id;
  const result = await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, id))
      .for('update');
    if (!user) throw unauthorized();
    const [row] = await tx.select().from(codes).where(eq(codes.userId, id));
    if (row?.email === user.email && row.verifiedAt) return true;
    const now = new Date();
    if (action === 'send') {
      if (row && now.getTime() - row.sentAt.getTime() < 60000)
        throw new AppError(429, 'WAIT', 'Please wait one minute before requesting another code.');
      const code = randomInt(1000000).toString().padStart(6, '0');
      const data = {
        email: user.email,
        digest: digest(id, code),
        sentAt: now,
        attempts: 0,
        verifiedAt: null,
      };
      await tx
        .insert(codes)
        .values({ userId: id, ...data })
        .onConflictDoUpdate({ target: codes.userId, set: data });
      try {
        await sendVerificationEmail(user.email, code);
      } catch {
        throw new AppError(
          503,
          'EMAIL_UNAVAILABLE',
          'Email delivery is unavailable. Please try again later.',
        );
      }
      return false;
    }
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(req.body);
    if (
      !row ||
      row.email !== user.email ||
      row.attempts >= 5 ||
      now.getTime() - row.sentAt.getTime() >= 600000
    )
      return false;
    const match = row.digest === digest(id, code);
    await tx
      .update(codes)
      .set(match ? { verifiedAt: now, digest: null } : { attempts: row.attempts + 1 })
      .where(eq(codes.userId, id));
    return match;
  });
  if (action === 'confirm' && !result)
    throw badRequest('Invalid or expired code. Request a new code after five attempts.');
  res.json({ verified: result });
});
