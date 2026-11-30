import { ApiError, apiFetch } from '@/api/client';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';

async function postAction(path: string): Promise<void> {
  if (subscriberDemoMode) return;
  await apiFetch<void>(path, { method: 'POST' });
}

export const toggleLike = (postId: string) => postAction(`/posts/${encodeURIComponent(postId)}/like`);
export const toggleSave = (postId: string) => postAction(`/posts/${encodeURIComponent(postId)}/save`);
export const toggleFollow = (creatorId: string) => postAction(`/creators/${encodeURIComponent(creatorId)}/follow`);

export async function addComment(postId: string, text: string): Promise<void> {
  if (!text.trim()) throw new ApiError(400, 'BAD_REQUEST', 'Write a comment first.');
  if (subscriberDemoMode) return;
  await apiFetch<void>(`/posts/${encodeURIComponent(postId)}/comments`, { method: 'POST', body: { text: text.trim() } });
}
