import { useQuery } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/api/client';
import { mockFeed } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import { assertSafeSubscriberPosts } from '@/features/subscriber/safe-content';
import type { FeedResponse, HomeFilter } from '@/features/subscriber/types';

export const feedKeys = { all: ['subscriber', 'feed'] as const, list: (filter: HomeFilter) => ['subscriber', 'feed', filter] as const };

export async function getFeed(filter: HomeFilter): Promise<FeedResponse> {
  if (subscriberDemoMode) {
    return {
      ...mockFeed,
      posts: filter === 'following'
        ? mockFeed.posts.filter((post) => post.creator.id === 'creator-ama' || post.creator.id === 'creator-malik')
        : mockFeed.posts,
      stories: filter === 'following'
        ? mockFeed.stories.filter((story) => story.creator.isFollowing)
        : mockFeed.stories,
    };
  }
  if (filter === 'following') throw new ApiError(501, 'NOT_IMPLEMENTED', 'The API does not yet provide a Following feed.');
  const result = await apiFetch<FeedResponse>('/feed');
  assertSafeSubscriberPosts(result.posts);
  return result;
}

export function useFeed(filter: HomeFilter) {
  return useQuery({ queryKey: feedKeys.list(filter), queryFn: () => getFeed(filter), retry: false });
}
