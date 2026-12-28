import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PostType } from '@content-platform/shared';
import type * as ImagePicker from 'expo-image-picker';

import { ApiError, apiFetch } from '@/api/client';
import { contentKeys } from '@/features/feed/content.service';
import type { PostDetailResponse, SubscriberPost } from '@/features/subscriber/types';

const PAGE_SIZE = 20;
export const postKeys = {
  mine: ['creator', 'posts', 'mine'] as const,
  feed: (following: boolean) =>
    ['subscriber', 'feed', following ? 'following' : 'for-you'] as const,
};

export type PostPage = { posts: SubscriberPost[]; nextCursor: string | null };
export type PostDraft = {
  type: PostType;
  caption: string;
  textContent: string;
  isPremium: boolean;
  asset?: ImagePicker.ImagePickerAsset;
};

async function uploadAsset(
  asset: ImagePicker.ImagePickerAsset,
  type: 'image' | 'video',
): Promise<string> {
  const allowedMimeTypes =
    type === 'image'
      ? ['image/jpeg', 'image/png', 'image/webp']
      : ['video/mp4', 'video/quicktime', 'video/webm'];
  const maxSize = type === 'image' ? 15 * 1024 * 1024 : 100 * 1024 * 1024;
  if (!asset.mimeType || !allowedMimeTypes.includes(asset.mimeType))
    throw new ApiError(400, 'INVALID_MEDIA_TYPE', `Choose a supported ${type} file.`);
  if (asset.fileSize != null && asset.fileSize > maxSize)
    throw new ApiError(
      400,
      'MEDIA_TOO_LARGE',
      `${type === 'image' ? 'Images' : 'Videos'} must be under ${type === 'image' ? '15 MB' : '100 MB'}.`,
    );
  const signed = await apiFetch<{
    cloudName: string;
    apiKey: string;
    timestamp: number;
    publicId: string;
    signature: string;
    allowedFormats: string;
    maxFileSize: number;
    type: 'authenticated';
    resourceType: 'image' | 'video';
  }>('/media/posts/signature', { method: 'POST', body: { mediaType: type } });
  const form = new FormData();
  form.append('file', {
    uri: asset.uri,
    type: asset.mimeType,
    name: asset.fileName ?? `creator-post.${type === 'image' ? 'jpg' : 'mp4'}`,
  } as unknown as Blob);
  form.append('api_key', signed.apiKey);
  form.append('timestamp', String(signed.timestamp));
  form.append('public_id', signed.publicId);
  form.append('signature', signed.signature);
  form.append('allowed_formats', signed.allowedFormats);
  form.append('max_file_size', String(signed.maxFileSize));
  form.append('type', signed.type);
  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/${signed.resourceType}/upload`,
      { method: 'POST', body: form },
    );
  } catch {
    throw new ApiError(
      0,
      'UPLOAD_NETWORK_ERROR',
      'Upload failed. Check your connection and try again.',
    );
  }
  const result = (await response.json().catch(() => null)) as {
    public_id?: string;
    error?: { message?: string };
  } | null;
  if (!response.ok || result?.public_id !== signed.publicId)
    throw new ApiError(
      response.status,
      'UPLOAD_FAILED',
      result?.error?.message ?? 'Cloudinary could not upload this file.',
    );
  return signed.publicId;
}

async function getUploadedMediaPublicId(draft: PostDraft) {
  if (draft.type === 'text') return undefined;
  if (!draft.asset)
    throw new ApiError(400, 'MEDIA_REQUIRED', 'Choose an image or video before publishing.');
  return uploadAsset(draft.asset, draft.type);
}

export async function createPost(draft: PostDraft) {
  const mediaPublicId = await getUploadedMediaPublicId(draft);
  return (
    await apiFetch<{ post: SubscriberPost }>('/posts', {
      method: 'POST',
      body: {
        type: draft.type,
        caption: draft.caption.trim() || null,
        textContent: draft.type === 'text' ? draft.textContent.trim() : null,
        isPremium: draft.isPremium,
        ...(mediaPublicId ? { mediaPublicId } : {}),
      },
    })
  ).post;
}

export async function updatePost(id: string, draft: Omit<PostDraft, 'type'> & { type?: PostType }) {
  const mediaPublicId =
    draft.type && draft.type !== 'text' ? await mediaPublicIdForEdit(draft) : undefined;
  return (
    await apiFetch<{ post: SubscriberPost }>(`/posts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: {
        caption: draft.caption.trim() || null,
        textContent: draft.textContent.trim() || null,
        isPremium: draft.isPremium,
        ...(mediaPublicId ? { mediaPublicId } : {}),
      },
    })
  ).post;
}

async function mediaPublicIdForEdit(draft: {
  type?: PostType;
  asset?: ImagePicker.ImagePickerAsset;
}) {
  if (!draft.type || draft.type === 'text') return undefined;
  if (!draft.asset) return undefined;
  return uploadAsset(draft.asset, draft.type);
}

export async function deletePost(id: string) {
  await apiFetch<void>(`/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function getMyPosts(cursor?: string): Promise<PostPage> {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/posts/me?${params.toString()}`);
}

export function useMyPosts() {
  return useInfiniteQuery({
    queryKey: postKeys.mine,
    queryFn: ({ pageParam }) => getMyPosts(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
}

export function useManagedPost(id: string) {
  return useQuery({
    queryKey: contentKeys.detail(id),
    queryFn: () => apiFetch<PostDetailResponse>(`/posts/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
    retry: false,
  });
}

export function usePostMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createPost,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.mine }),
        queryClient.invalidateQueries({ queryKey: ['subscriber', 'creators'] }),
        queryClient.invalidateQueries({ queryKey: ['creator', 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: postKeys.feed(false) }),
        queryClient.invalidateQueries({ queryKey: postKeys.feed(true) }),
      ]);
    },
  });
}

export function useUpdatePostMutation(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (draft: Omit<PostDraft, 'type'> & { type?: PostType }) => updatePost(id, draft),
    onSuccess: async (post) => {
      queryClient.setQueryData(contentKeys.detail(id), (current: PostDetailResponse | undefined) =>
        current ? { ...current, post } : current,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.mine }),
        queryClient.invalidateQueries({ queryKey: ['subscriber', 'creators'] }),
        queryClient.invalidateQueries({ queryKey: ['creator', 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['subscriber', 'feed'] }),
        queryClient.invalidateQueries({ queryKey: contentKeys.detail(id) }),
      ]);
    },
  });
}

export function useDeletePostMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deletePost,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.mine }),
        queryClient.invalidateQueries({ queryKey: ['subscriber', 'creators'] }),
        queryClient.invalidateQueries({ queryKey: ['creator', 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: postKeys.feed(false) }),
        queryClient.invalidateQueries({ queryKey: postKeys.feed(true) }),
      ]);
    },
  });
}
