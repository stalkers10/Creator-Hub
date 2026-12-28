import { useInfiniteQuery } from '@tanstack/react-query';

import { apiFetch } from '@/api/client';
import { mockFeed } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import { assertSafeSubscriberPosts } from '@/features/subscriber/safe-content';
import type { FeedResponse, HomeFilter } from '@/features/subscriber/types';

export const feedKeys = {
  all: ['subscriber', 'feed'] as const,
  list: (filter: HomeFilter) => ['subscriber', 'feed', filter] as const,
};

export async function getFeed(filter: HomeFilter, cursor?: string): Promise<FeedResponse> {
  if (subscriberDemoMode) {
    return {
      ...mockFeed,
      posts:
        filter === 'following'
          ? mockFeed.posts.filter(
              (post) => post.creator.id === 'creator-ama' || post.creator.id === 'creator-malik',
            )
          : mockFeed.posts,
      stories:
        filter === 'following'
          ? mockFeed.stories.filter((story) => story.creator.isFollowing)
          : mockFeed.stories,
    };
  }
  const params = new URLSearchParams({ limit: '20', following: String(filter === 'following') });
  if (cursor) params.set('cursor', cursor);
  const result = await apiFetch<FeedResponse>(`/feed?${params.toString()}`);
  assertSafeSubscriberPosts(result.posts);
  return result;
}

export function useFeed(filter: HomeFilter) {
  return useInfiniteQuery({
    queryKey: feedKeys.list(filter),
    refetchOnMount: false,
    queryFn: ({ pageParam }) => getFeed(filter, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
}
