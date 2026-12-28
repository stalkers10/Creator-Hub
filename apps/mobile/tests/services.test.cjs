const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.EXPO_PUBLIC_API_URL = 'http://localhost:4000';
process.env.EXPO_PUBLIC_SUBSCRIBER_DEMO_MODE = 'false';
// Use the app's in-memory web storage without loading native modules.
for (const [name, exports] of Object.entries({
  'react-native': { Platform: { OS: 'web' } },
  'expo-secure-store': {},
  'expo-constants': {},
})) {
  const filename = require.resolve(name);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
}
require('tsx/cjs');
const { getOrCreateDeviceId } = require('../src/lib/device-id');
const { secureStorage } = require('../src/lib/secure-storage');
const { apiFetch } = require('../src/api/client');
const {
  beginCheckout,
  verifyPaymentStatus,
} = require('../src/features/subscription/subscription.service');
const { assertSafeSubscriberPosts } = require('../src/features/subscriber/safe-content');
test('startup requests share one device', async () => {
  const ids = await Promise.all(Array.from({ length: 8 }, getOrCreateDeviceId));
  assert.equal(new Set(ids).size, 1);
  assert.equal(ids[0], await secureStorage.getDeviceId());
});
test('unavailable provider cannot trigger an approval prompt', async (t) => {
  t.mock.method(global, 'fetch', async (url) =>
    url.endsWith('/subscriptions')
      ? Response.json({ subscription: { id: 'pending' } })
      : Response.json({ error: { code: 'PAYMENT_PROVIDER_UNAVAILABLE' } }, { status: 503 }),
  );
  const checkout = await beginCheckout({
    operator: 'mtn',
    phoneNumber: '677000000',
    planId: 'example',
  });
  assert.equal(checkout.paymentId, null);
  assert.equal(checkout.providerUnavailable, true);
});
test('active membership cannot confirm an outstanding renewal', async (t) => {
  t.mock.method(global, 'fetch', async (url) =>
    url.endsWith('/verify')
      ? Response.json({ subscription: { status: 'active' } })
      : Response.json({ payments: [{ id: 'new', status: 'pending' }] }),
  );
  assert.equal((await verifyPaymentStatus('new')).status, 'pending');
});
test('late unauthorized response cannot log out a newer session', async (t) => {
  await secureStorage.setAccessToken('old');
  t.mock.method(global, 'fetch', async () => {
    await secureStorage.setAccessToken('new');
    return Response.json({ error: { code: 'UNAUTHORIZED' } }, { status: 401 });
  });
  await assert.rejects(apiFetch('/users/me'), { status: 401 });
  assert.equal(await secureStorage.getAccessToken(), 'new');
});
test('locked posts with leaked text are rejected', () => {
  assert.throws(
    () =>
      assertSafeSubscriberPosts([
        { isPremium: true, viewerHasAccess: false, media: [], textContent: 'private' },
      ]),
    { code: 'UNSAFE_CONTENT_RESPONSE' },
  );
});
