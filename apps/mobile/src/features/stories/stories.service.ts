import { useQuery } from '@tanstack/react-query';

import { ApiError } from '@/api/client';
import { mockFeed } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import type { StorySummary } from '@/features/subscriber/types';

export const storyKeys = { all: ['subscriber', 'stories'] as const };

export async function getStories(): Promise<StorySummary[]> {
  if (!subscriberDemoMode)
    throw new ApiError(501, 'NOT_IMPLEMENTED', 'The API does not have a stories endpoint yet.');
  return mockFeed.stories;
}

export function useStories() {
  return useQuery({ queryKey: storyKeys.all, queryFn: getStories, retry: false });
}
