import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../src/config/env';
import { db, pool } from '../src/db';
import { creatorProfiles, posts, subscriptionPlans, users } from '../src/db/schema';

async function seed() {
  const url = new URL(env.DATABASE_URL);
  if (
    env.NODE_ENV !== 'development' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.search
  )
    throw Error('Development seed requires a local development database');
  const userId = '5257d5d6-92b2-4bc3-9cc0-7280d99f3845';
  const creatorId = 'cacfca74-d15c-4028-b5d9-737bef1af550';
  const passwordHash = await bcrypt.hash(randomUUID(), 12);
  await db.transaction(async (tx) => {
    await tx
      .insert(users)
      .values({
        id: userId,
        name: 'Douala Studio',
        email: 'studio@creator-hub.invalid',
        passwordHash,
        role: 'creator',
      })
      .onConflictDoNothing({ target: users.id });
    await tx
      .insert(creatorProfiles)
      .values({
        id: creatorId,
        userId,
        displayName: 'Douala Studio',
        bio: 'Local demo creator',
        approvalStatus: 'approved',
      })
      .onConflictDoNothing({ target: creatorProfiles.id });
    await tx
      .insert(subscriptionPlans)
      .values({
        id: '1e947d48-fcac-4bec-895c-7a6d129cf2e5',
        creatorId,
        name: 'Studio monthly',
        price: 1000,
        priceXaf: 1000,
        durationDays: 30,
        currency: 'XAF',
        billingInterval: 'monthly',
      })
      .onConflictDoNothing({ target: subscriptionPlans.id });
    await tx
      .insert(posts)
      .values([
        {
          id: 'fe1007df-1150-41fb-b244-768b41ccfb60',
          creatorId,
          type: 'text',
          textContent: 'What is your favourite place to photograph in Douala?',
        },
        {
          id: '4725d3e7-ef3a-48b1-b7ba-f82cf979475e',
          creatorId,
          type: 'text',
          caption: 'Members only',
          isPremium: true,
          textContent: 'Behind the scenes at the studio.',
        },
      ])
      .onConflictDoNothing({ target: posts.id });
  });
  console.log('Development creator, XAF plan and sample posts ready.');
}
void seed().finally(() => pool.end());
