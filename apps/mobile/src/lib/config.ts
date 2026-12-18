import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Base URL of the backend API.
 * - Android emulator: http://10.0.2.2:4000
 * - Physical device: your computer's LAN IP, or a public tunnel URL
 * Set it in apps/mobile/.env. This is intentionally not inferred: an unset URL
 * should produce a configuration error instead of silently targeting localhost.
 */
function resolveApiUrl(rawUrl: string | undefined): string {
  const cleaned =
    rawUrl
      ?.trim()
      .replace(/\/+$/, '')
      .replace(/\/api\/v1$/i, '') ?? '';
  if (!cleaned || Platform.OS === 'web') return cleaned;

  try {
    const parsed = new URL(cleaned);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      const hostUri = Constants.expoConfig?.hostUri;
      const devHost = hostUri?.split(':')[0];
      if (devHost && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(devHost)) {
        parsed.hostname = devHost;
        return parsed.toString().replace(/\/+$/, '');
      }
    }
  } catch {
    // Keep the configured value if it is not a standard URL.
  }

  return cleaned;
}

export const API_URL = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL);
