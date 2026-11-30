/**
 * Base URL of the backend API.
 * - Android emulator: http://10.0.2.2:4000
 * - Physical device: your computer's LAN IP, or a public tunnel URL
 * Set it in apps/mobile/.env. This is intentionally not inferred: an unset URL
 * should produce a configuration error instead of silently targeting localhost.
 */
const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');

// Older local setup notes used /api/v1, but this API mounts routes at its root.
export const API_URL = configuredApiUrl?.replace(/\/api\/v1$/i, '') ?? '';
