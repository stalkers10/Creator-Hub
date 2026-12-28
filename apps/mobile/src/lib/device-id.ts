import { secureStorage } from './secure-storage';

function createDeviceId(): string {
  const bytes = new Uint8Array(16);
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
  } else {
    // Device IDs are persistent identifiers, not credentials. Keep a fallback
    // for runtimes without Web Crypto so startup never depends on a native module.
    for (let index = 0; index < bytes.length; index += 1)
      bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Returns the identifier of this device, creating it on first launch.
 * The backend uses it to track the free daily viewing time of visitors
 * (see spec FR16). Concurrent startup requests must share one identifier.
 */
let device: Promise<string> | undefined;
export function getOrCreateDeviceId() {
  return (device ??= loadDevice().catch((error) => {
    device = undefined;
    throw error;
  }));
}
async function loadDevice(): Promise<string> {
  const existing = await secureStorage.getDeviceId();
  if (existing) return existing;
  const id = createDeviceId();
  await secureStorage.setDeviceId(id);
  return id;
}
