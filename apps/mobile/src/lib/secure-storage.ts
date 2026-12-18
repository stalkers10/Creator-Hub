import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEYS = {
  accessToken: 'auth.accessToken',
  deviceId: 'device.id',
} as const;

// Expo SecureStore does not support web. Keep web sessions in memory only; they
// are cleared on reload. Native builds continue to use the OS secure store.
const webSession = new Map<string, string>();

function getItem(key: string): Promise<string | null> {
  return Platform.OS === 'web'
    ? Promise.resolve(webSession.get(key) ?? null)
    : SecureStore.getItemAsync(key);
}

function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    webSession.set(key, value);
    return Promise.resolve();
  }
  return SecureStore.setItemAsync(key, value);
}

function deleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    webSession.delete(key);
    return Promise.resolve();
  }
  return SecureStore.deleteItemAsync(key);
}

export const secureStorage = {
  getAccessToken: () => getItem(KEYS.accessToken),
  setAccessToken: (token: string) => setItem(KEYS.accessToken, token),
  clearAccessToken: () => deleteItem(KEYS.accessToken),
  getDeviceId: () => getItem(KEYS.deviceId),
  setDeviceId: (id: string) => setItem(KEYS.deviceId, id),
};
