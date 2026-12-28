import { eq } from 'drizzle-orm';
import { db } from '../db';
import { users } from '../db/schema';
import { forbidden, unauthorized } from './errors';

export async function currentUser(id: string) {
  const [user] = await db
    .select({ id: users.id, status: users.status, role: users.role })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!user) throw unauthorized();
  if (user.status !== 'active') throw forbidden('Account is inactive');
  return { id: user.id, role: user.role };
}
