import { useQuery } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/api/client';
import { getMockCreator, mockCreatorProfiles } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import type { CreatorProfileResponse, CreatorSummary } from '@/features/subscriber/types';
import { assertSafeSubscriberPosts } from '@/features/subscriber/safe-content';

export const creatorKeys = {
  all: ['subscriber', 'creators'] as const,
  search: (term: string) => ['subscriber', 'creators', 'search', term] as const,
  detail: (id: string) => ['subscriber', 'creators', id] as const,
};

export async function searchCreators(term: string): Promise<CreatorSummary[]> {
  if (subscriberDemoMode) {
    const creators = Object.values(mockCreatorProfiles).map((profile) => profile.creator);
    const query = term.trim().toLowerCase();
    return query ? creators.filter((creator) => `${creator.displayName} ${creator.category ?? ''}`.toLowerCase().includes(query)) : creators;
  }
  const result = await apiFetch<{ creators: CreatorSummary[] }>('/creators');
  const query = term.trim().toLowerCase();
  return query ? result.creators.filter((creator) => creator.displayName.toLowerCase().includes(query)) : result.creators;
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

export function useCreatorSearch(term: string) {
  return useQuery({ queryKey: creatorKeys.search(term), queryFn: () => searchCreators(term), retry: false });
}

export function useCreatorProfile(id: string) {
  return useQuery({
    queryKey: creatorKeys.detail(id),
    queryFn: () => id ? getCreatorProfile(id) : Promise.reject(new ApiError(400, 'BAD_REQUEST', 'Creator ID is required.')),
    enabled: Boolean(id),
    retry: false,
  });
}
