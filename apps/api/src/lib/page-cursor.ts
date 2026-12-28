import { sql, type SQLWrapper } from 'drizzle-orm';
import { z } from 'zod';
import { badRequest } from './errors';

// Preserve PostgreSQL's microseconds. Date.toISOString truncates them and skips tied rows.
export const cursorTime = (column: SQLWrapper) =>
  sql<string>`to_char(${column} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
export function encodeCursor(createdAt: string, id: string) {
  return Buffer.from(`${createdAt}|${id}`).toString('base64url');
}
export function decodeCursor(value?: string) {
  if (!value) return;
  const [createdAt, id, extra] = Buffer.from(value, 'base64url').toString().split('|');
  if (
    extra !== undefined ||
    !id ||
    !createdAt ||
    !z.string().datetime().safeParse(createdAt).success ||
    !z.string().uuid().safeParse(id).success
  )
    throw badRequest('Invalid page cursor');
  return { createdAt, id };
}
