import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/api/client';
import { getMockCreator, mockCreatorProfiles } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import type {
  SubscriberPost,
  CreatorDashboard,
  CreatorProfileResponse,
  CreatorSummary,
} from '@/features/subscriber/types';
import type { UpdateCreatorProfileRequest } from '@content-platform/shared';
import { assertSafeSubscriberPosts } from '@/features/subscriber/safe-content';

export const creatorKeys = {
  all: ['subscriber', 'creators'] as const,
  search: (term: string) => ['subscriber', 'creators', 'search', term] as const,
  discovery: (search: string, category: string | null) =>
    ['subscriber', 'creators', 'discovery', search, category] as const,
  categories: ['subscriber', 'creators', 'categories'] as const,
  detail: (id: string) => ['subscriber', 'creators', id] as const,
  dashboard: ['creator', 'dashboard'] as const,
};

export async function searchCreators(term: string): Promise<CreatorSummary[]> {
  if (subscriberDemoMode) {
    const creators = Object.values(mockCreatorProfiles).map((profile) => profile.creator);
    const query = term.trim().toLowerCase();
    return query
      ? creators.filter((creator) =>
          `${creator.displayName} ${creator.username ?? ''} ${creator.category ?? ''}`
            .toLowerCase()
            .includes(query),
        )
      : creators;
  }
  return (
    await apiFetch<{ creators: CreatorSummary[] }>(
      `/creators?${new URLSearchParams({ search: term.trim(), limit: '50' })}`,
    )
  ).creators;
}

const PAGE_SIZE = 20;
export async function getCreatorPage(
  search: string,
  category: string | null,
  cursor?: string,
): Promise<{ creators: CreatorSummary[]; nextCursor: string | null }> {
  if (subscriberDemoMode) {
    const term = search.trim().toLowerCase();
    const rows = Object.values(mockCreatorProfiles)
      .map((item) => item.creator)
      .filter(
        (creator) =>
          (!term ||
            `${creator.displayName} ${creator.username ?? ''}`.toLowerCase().includes(term)) &&
          (!category || creator.category === category),
      );
    const offset = Number(cursor ?? 0);
    return {
      creators: rows.slice(offset, offset + PAGE_SIZE),
      nextCursor: offset + PAGE_SIZE < rows.length ? String(offset + PAGE_SIZE) : null,
    };
  }
  const params = new URLSearchParams({ search, limit: String(PAGE_SIZE) });
  if (category) params.set('category', category);
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/creators?${params.toString()}`);
}

export async function getCreatorCategories(): Promise<string[]> {
  if (subscriberDemoMode)
    return [
      ...new Set(
        Object.values(mockCreatorProfiles)
          .map(({ creator }) => creator.category)
          .filter((category): category is string => Boolean(category)),
      ),
    ].sort();
  return (await apiFetch<{ categories: string[] }>('/creators/categories')).categories;
}

export async function getCreatorProfile(id: string): Promise<CreatorProfileResponse> {
  if (subscriberDemoMode) {
    const mock = getMockCreator(id);
    if (!mock) throw new ApiError(404, 'NOT_FOUND', 'Creator not found in the demo data.');
    return mock;
  }
  const result = await apiFetch<CreatorProfileResponse>(`/creators/${encodeURIComponent(id)}`);
  assertSafeSubscriberPosts(result.posts);
  return result;
}

export async function updateCreatorProfile(input: UpdateCreatorProfileRequest) {
  return (
    await apiFetch<{ creator: CreatorSummary }>('/creators/me', { method: 'PUT', body: input })
  ).creator;
}

export async function uploadCreatorCover(asset: {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
}) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(asset.mimeType ?? ''))
    throw new ApiError(400, 'INVALID_IMAGE', 'Choose a JPG, PNG or WebP image.');
  if ((asset.fileSize ?? 0) > 5 * 1024 * 1024)
    throw new ApiError(400, 'IMAGE_TOO_LARGE', 'Choose an image smaller than 5 MB.');
  const signed = await apiFetch<{
    cloudName: string;
    apiKey: string;
    timestamp: number;
    publicId: string;
    signature: string;
    allowedFormats: string;
    maxFileSize: number;
  }>('/media/creator-cover/signature', { method: 'POST', body: {} });
  const data = new FormData();
  data.append('file', {
    uri: asset.uri,
    type: asset.mimeType!,
    name: asset.fileName ?? 'cover.jpg',
  } as unknown as Blob);
  data.append('api_key', signed.apiKey);
  data.append('timestamp', String(signed.timestamp));
  data.append('public_id', signed.publicId);
  data.append('signature', signed.signature);
  data.append('allowed_formats', signed.allowedFormats);
  data.append('max_file_size', String(signed.maxFileSize));
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/image/upload`,
    { method: 'POST', body: data },
  );
  if (!response.ok)
    throw new ApiError(response.status, 'UPLOAD_FAILED', 'Cover image upload failed.');
  return `https://res.cloudinary.com/${encodeURIComponent(signed.cloudName)}/image/upload/${signed.publicId.split('/').map(encodeURIComponent).join('/')}`;
}

export function useCreatorSearch(term: string) {
  return useQuery({
    queryKey: creatorKeys.search(term),
    queryFn: () => searchCreators(term),
    retry: false,
  });
}

export function useCreatorDiscovery(search: string, category: string | null) {
  return useInfiniteQuery({
    queryKey: creatorKeys.discovery(search, category),
    queryFn: ({ pageParam }) => getCreatorPage(search, category, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: false,
  });
}

export function useCreatorCategories() {
  return useQuery({
    queryKey: creatorKeys.categories,
    queryFn: getCreatorCategories,
    retry: false,
  });
}

export function useCreatorProfile(id: string) {
  return useQuery({
    queryKey: creatorKeys.detail(id),
    queryFn: () =>
      id
        ? getCreatorProfile(id)
        : Promise.reject(new ApiError(400, 'BAD_REQUEST', 'Creator ID is required.')),
    enabled: Boolean(id),
    retry: false,
  });
}

export async function getCreatorDashboard(): Promise<CreatorDashboard> {
  return (await apiFetch<{ dashboard: CreatorDashboard }>('/creators/me/dashboard')).dashboard;
}

export function useCreatorDashboard() {
  return useQuery({
    queryKey: creatorKeys.dashboard,
    queryFn: getCreatorDashboard,
    retry: false,
  });
}

export function useOlderCreatorPosts(id: string, cursor?: string | null) {
  return useInfiniteQuery({
    queryKey: [...creatorKeys.detail(id), 'older', cursor],
    enabled: Boolean(cursor),
    initialPageParam: cursor ?? '',
    queryFn: async ({ pageParam }) => {
      const page = await apiFetch<{ posts: SubscriberPost[]; nextCursor: string | null }>(
        `/posts?${new URLSearchParams({ creatorId: id, cursor: pageParam, limit: '20' })}`,
      );
      assertSafeSubscriberPosts(page.posts);
      return page;
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
}
