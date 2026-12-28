import type { ApiErrorBody } from '@content-platform/shared';

import { queryClient } from '@/lib/query-client';
import { API_URL } from '@/lib/config';
import { getOrCreateDeviceId } from '@/lib/device-id';
import { secureStorage } from '@/lib/secure-storage';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
};

/** Small fetch wrapper: adds the JSON headers, the access token and the device id. */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!API_URL) {
    throw new ApiError(
      0,
      'CONFIGURATION_ERROR',
      'The API address is missing. Set EXPO_PUBLIC_API_URL in apps/mobile/.env and restart Expo.',
    );
  }

  let token: string | null;
  let deviceId: string;
  try {
    [token, deviceId] = await Promise.all([secureStorage.getAccessToken(), getOrCreateDeviceId()]);
  } catch {
    throw new ApiError(
      0,
      'CLIENT_STORAGE_ERROR',
      'The app could not prepare secure session storage. Restart the app and try again.',
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': deviceId,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Could not reach CreatorHub. Check that the API is running and that this device can reach your computer.',
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 204) return undefined as T;

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (
      response.status === 401 &&
      token &&
      !path.startsWith('/auth/login') &&
      token === (await secureStorage.getAccessToken())
    ) {
      await secureStorage.clearAccessToken();
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      queryClient.setQueryData(['auth', 'me'], null);
    }
    const error = (data as ApiErrorBody | null)?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'UNKNOWN_ERROR',
      error?.message ?? 'Request failed',
      error?.details,
    );
  }
  if (data === null)
    throw new ApiError(502, 'INVALID_RESPONSE', 'The server did not return a valid response.');
  return data as T;
}
