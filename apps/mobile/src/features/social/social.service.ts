import { ApiError, apiFetch } from '@/api/client';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import { queryClient } from '@/lib/query-client';
import { creatorKeys } from '@/features/creators/creators.service';

async function postAction(path: string): Promise<void> {
  if (subscriberDemoMode) return;
  await apiFetch<void>(path, { method: 'POST' });
}

export const toggleLike = (postId: string) => postAction(`/posts/${encodeURIComponent(postId)}/like`);
export const toggleSave = (postId: string) => postAction(`/posts/${encodeURIComponent(postId)}/save`);
export async function toggleFollow(creatorId: string, currentlyFollowing = false, currentFollowerCount = 0): Promise<{ following: boolean; followerCount: number }> {
  if (subscriberDemoMode) return { following: !currentlyFollowing, followerCount: currentFollowerCount + (currentlyFollowing ? -1 : 1) };
  const result = await apiFetch<{ following: boolean; followerCount: number }>(`/creators/${encodeURIComponent(creatorId)}/follow`, { method: 'POST' });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: creatorKeys.all }),
    queryClient.invalidateQueries({ queryKey: creatorKeys.detail(creatorId) }),
  ]);
  return result;
}

export async function addComment(postId: string, text: string): Promise<void> {
  if (!text.trim()) throw new ApiError(400, 'BAD_REQUEST', 'Write a comment first.');
  if (subscriberDemoMode) return;
  await apiFetch<void>(`/posts/${encodeURIComponent(postId)}/comments`, { method: 'POST', body: { text: text.trim() } });
}
