import { useQuery } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/api/client';
import { getMockPost } from '@/features/subscriber/demo-data';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import type { PostDetailResponse } from '@/features/subscriber/types';
import { assertSafeSubscriberPosts } from '@/features/subscriber/safe-content';

export const contentKeys = { detail: (id: string) => ['subscriber', 'content', id] as const };

export async function getPostDetail(id: string): Promise<PostDetailResponse> {
  if (subscriberDemoMode) {
    const mock = getMockPost(id);
    if (!mock) throw new ApiError(404, 'NOT_FOUND', 'Post not found in the demo data.');
    return mock;
  }
  if (!id) throw new ApiError(400, 'BAD_REQUEST', 'Post ID is required.');
  const result = await apiFetch<PostDetailResponse>(`/posts/${encodeURIComponent(id)}`);
  assertSafeSubscriberPosts([result.post]);
  return result;
}

export function usePostDetail(id: string) {
  return useQuery({
    queryKey: contentKeys.detail(id),
    queryFn: () => getPostDetail(id),
    enabled: Boolean(id),
    retry: false,
  });
}
