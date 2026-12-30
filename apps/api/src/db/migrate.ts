import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { db, pool } from './index';

async function main() {
  try {
    await migrate(db, { migrationsFolder: 'apps/api/drizzle' });
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Database migration failed', error);
  process.exitCode = 1;
});
