/** True when a database error is a PostgreSQL unique constraint violation (code 23505). */
export function isUniqueViolation(error: unknown): boolean {
  let current = error;
  for (let i = 0; i < 5 && current && typeof current === 'object'; i += 1) {
    const item = current as { code?: string; cause?: unknown };
    if (item.code === '23505') return true;
    current = item.cause;
  }
  return false;
}
