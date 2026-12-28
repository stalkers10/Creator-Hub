import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

async function run() {
  if (!process.env.DATABASE_URL) process.loadEnvFile();
  const url = new URL(process.env.DATABASE_URL!);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.search)
    throw Error('Use a local PostgreSQL URL without overrides for integration tests');
  const admin = new Client({ connectionString: url.href });
  const name = 'creator_test_' + randomUUID().replaceAll('-', '');
  await admin.connect();
  try {
    await admin.query('create database ' + name);
    try {
      url.pathname = '/' + name;
      const client = new Client({ connectionString: url.href });
      await client.connect();
      try {
        await migrate(drizzle(client), { migrationsFolder: './drizzle' });
      } finally {
        await client.end();
      }
      const result = spawnSync(
        process.execPath,
        [
          require.resolve('vitest/package.json').replace(/package\.json$/, 'vitest.mjs'),
          'run',
          '--no-file-parallelism',
          '--testTimeout=30000',
          '--hookTimeout=60000',
        ],
        {
          stdio: 'inherit',
          env: {
            ...process.env,
            NODE_ENV: 'test',
            DATABASE_URL: url.href,
            TEST_DATABASE_URL: url.href,
            CAMPAY_WEBHOOK_KEY: '',
            CAMPAY_BASE_URL: '',
            BREVO_SENDER_EMAIL: '',
            BREVO_SENDER_NAME: '',
            RUN_PROFILE_DB_TESTS: 'true',
            RUN_PASSWORD_RESET_DB_TESTS: 'true',
            BREVO_API_KEY: '',
            CAMPAY_PERMANENT_ACCESS_TOKEN: '',
            CAMPAY_APP_USERNAME: '',
            CAMPAY_APP_PASSWORD: '',
            SMTP_HOST: '',
            CLOUDINARY_API_SECRET: '',
            DAILY_FREE_SECONDS: '900',
            USAGE_HEARTBEAT_MAX_GAP_SECONDS: '30',
          },
        },
      );
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    } finally {
      await admin.query('drop database ' + name + ' with (force)');
    }
  } finally {
    await admin.end();
  }
}
void run();
