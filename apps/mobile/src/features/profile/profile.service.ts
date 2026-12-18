import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AuthResponse,
  ChangePasswordRequest,
  CurrentUserProfile,
  PublicUserProfile,
  UpdatePreferencesRequest,
  UpdateProfileRequest,
  UserPreferences,
} from '@content-platform/shared';

import { ApiError, apiFetch } from '@/api/client';
import { authKeys } from '@/features/auth/auth.service';
import { creatorKeys } from '@/features/creators/creators.service';
import { mockFeed } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import type { SubscriberPost } from '@/features/subscriber/types';
import { secureStorage } from '@/lib/secure-storage';

export type SubscriberProfile = CurrentUserProfile;
export const profileKeys = {
  me: ['subscriber', 'profile'] as const,
  public: (id: string) => ['users', 'public', id] as const,
  saved: ['subscriber', 'saved'] as const,
};

export async function getProfile(): Promise<SubscriberProfile> {
  return (await apiFetch<{ user: CurrentUserProfile }>('/users/me')).user;
}

export async function getPublicProfile(id: string): Promise<PublicUserProfile> {
  return (await apiFetch<{ user: PublicUserProfile }>(`/users/${encodeURIComponent(id)}`)).user;
}

export async function updateProfile(input: UpdateProfileRequest): Promise<SubscriberProfile> {
  return (
    await apiFetch<{ user: CurrentUserProfile }>('/users/me', { method: 'PATCH', body: input })
  ).user;
}

export async function updatePreferences(input: UpdatePreferencesRequest): Promise<UserPreferences> {
  return (
    await apiFetch<{ preferences: UserPreferences }>('/users/me/preferences', {
      method: 'PATCH',
      body: input,
    })
  ).preferences;
}

export async function changePassword(input: ChangePasswordRequest): Promise<void> {
  await apiFetch<void>('/users/me/password', { method: 'PATCH', body: input });
}

export async function uploadProfilePicture(
  uri: string,
  mimeType = 'image/jpeg',
  fileName = 'profile.jpg',
): Promise<SubscriberProfile> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType))
    throw new ApiError(400, 'INVALID_IMAGE', 'Choose a JPG, PNG or WebP image.');
  const signed = await apiFetch<{
    cloudName: string;
    apiKey: string;
    timestamp: number;
    publicId: string;
    signature: string;
    allowedFormats: string;
    maxFileSize: number;
  }>('/media/profile-picture/signature', { method: 'POST', body: {} });
  const data = new FormData();
  data.append('file', { uri, type: mimeType, name: fileName } as unknown as Blob);
  data.append('api_key', signed.apiKey);
  data.append('timestamp', String(signed.timestamp));
  data.append('public_id', signed.publicId);
  data.append('signature', signed.signature);
  data.append('allowed_formats', signed.allowedFormats);
  data.append('max_file_size', String(signed.maxFileSize));
  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/image/upload`,
      { method: 'POST', body: data },
    );
  } catch {
    throw new ApiError(
      0,
      'UPLOAD_NETWORK_ERROR',
      'Could not upload your profile photo. Check your connection and try again.',
    );
  }
  if (!response.ok)
    throw new ApiError(
      response.status,
      'UPLOAD_FAILED',
      'Profile photo upload failed. Please try another image.',
    );
  return updateProfile({ profilePicturePublicId: signed.publicId });
}

export async function getSavedPosts(): Promise<SubscriberPost[]> {
  if (subscriberDemoMode) return mockFeed.posts.filter((post) => post.isSaved);
  return (await apiFetch<{ posts: SubscriberPost[] }>('/posts/saved')).posts;
}

export async function switchCreatorMode(
  enable: boolean,
  displayName?: string,
): Promise<AuthResponse> {
  const result = await apiFetch<AuthResponse>('/users/me/creator-mode', {
    method: 'PATCH',
    body: displayName ? { enable, displayName } : { enable },
  });
  await secureStorage.setAccessToken(result.token);
  return result;
}

export function useProfile(enabled = true) {
  return useQuery({ queryKey: profileKeys.me, queryFn: getProfile, enabled, retry: false });
}
export function usePublicProfile(id: string) {
  return useQuery({
    queryKey: profileKeys.public(id),
    queryFn: () => getPublicProfile(id),
    enabled: Boolean(id),
    retry: false,
  });
}
export function useSavedPosts() {
  return useQuery({ queryKey: profileKeys.saved, queryFn: getSavedPosts, retry: false });
}

export function useCreatorModeMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ enable, displayName }: { enable: boolean; displayName?: string }) =>
      switchCreatorMode(enable, displayName),
    onSuccess: (result) => {
      client.setQueryData(authKeys.me, result.user);
      void client.invalidateQueries({ queryKey: profileKeys.me });
      void client.invalidateQueries({ queryKey: creatorKeys.all });
    },
  });
}
