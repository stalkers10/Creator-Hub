import type {
  AuthenticationState,
  AuthResponse,
  CurrentUserProfile,
  ForgotPasswordRequest,
  LoginRequest,
  MessageResponse,
  PublicUser,
  RegistrationRequest,
  ResetPasswordRequest,
} from '@content-platform/shared';
import { useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/api/client';
import { setVisitorMode } from '@/features/auth/visitor-mode';
import { secureStorage } from '@/lib/secure-storage';

import { queryClient } from '@/lib/query-client';

export const authKeys = { me: ['auth', 'me'] as const };

export async function login(input: LoginRequest): Promise<AuthResponse> {
  const result = await apiFetch<AuthResponse>('/auth/login', { method: 'POST', body: input });
  await secureStorage.setAccessToken(result.token);
  setVisitorMode(false);
  await queryClient.cancelQueries();
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  queryClient.setQueryData(authKeys.me, result.user);
  return result;
}

export async function register(input: RegistrationRequest): Promise<AuthResponse> {
  const result = await apiFetch<AuthResponse>('/auth/register', { method: 'POST', body: input });
  await secureStorage.setAccessToken(result.token);
  setVisitorMode(false);
  await queryClient.cancelQueries();
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  queryClient.setQueryData(authKeys.me, result.user);
  return result;
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<void>('/auth/logout', { method: 'POST' });
  } finally {
    await secureStorage.clearAccessToken();
    await queryClient.cancelQueries();
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    queryClient.setQueryData(authKeys.me, null);
  }
}

type Verification = { verified: boolean };
export const getVerification = () => apiFetch<Verification>('/auth/verification');
export const sendCode = () => apiFetch<Verification>('/auth/verification/send', { method: 'POST' });
export const verifyEmail = (code: string) =>
  apiFetch<Verification>('/auth/verification/confirm', { method: 'POST', body: { code } });
export async function forgotPassword(email: string): Promise<void> {
  const body: ForgotPasswordRequest = { email };
  await apiFetch<MessageResponse>('/auth/forgot-password', { method: 'POST', body });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const body: ResetPasswordRequest = { token, password };
  await apiFetch<MessageResponse>('/auth/reset-password', { method: 'POST', body });
  await secureStorage.clearAccessToken();
  await queryClient.cancelQueries();
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  queryClient.setQueryData(authKeys.me, null);
}

export async function getAuthenticatedUser(): Promise<PublicUser> {
  const response = await apiFetch<{ user: CurrentUserProfile }>('/users/me');
  return {
    id: response.user.id,
    name: response.user.name,
    email: response.user.email,
    role: response.user.role,
    isCreator: response.user.role === 'creator',
    isAdmin: response.user.role === 'admin',
  };
}

export function useAuthenticatedUser() {
  return useQuery({
    queryKey: authKeys.me,
    queryFn: getAuthenticatedUser,
    retry: false,
  });
}

export function useAuthenticationState(): AuthenticationState {
  const query = useAuthenticatedUser();
  if (query.isPending) return { status: 'loading', user: null };
  if (query.isError || !query.data) return { status: 'unauthenticated', user: null };
  return { status: 'authenticated', user: query.data };
}
