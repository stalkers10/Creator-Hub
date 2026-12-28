import { ApiError, apiFetch } from '@/api/client';
import { creatorKeys } from '@/features/creators/creators.service';
import { contentKeys } from '@/features/feed/content.service';
import { feedKeys } from '@/features/feed/feed.service';
import { profileKeys } from '@/features/profile/profile.service';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import { queryClient } from '@/lib/query-client';

export async function toggleLike(
  postId: string,
): Promise<{ liked: boolean; likeCount: number } | void> {
  if (subscriberDemoMode) return;
  const result = await apiFetch<{ liked: boolean; likeCount: number }>(
    `/posts/${encodeURIComponent(postId)}/like`,
    { method: 'POST' },
  );
  void queryClient.invalidateQueries({ queryKey: feedKeys.all });
  void queryClient.invalidateQueries({ queryKey: contentKeys.detail(postId) });
  return result;
}

export async function toggleSave(postId: string): Promise<{ saved: boolean } | void> {
  if (subscriberDemoMode) return;
  const result = await apiFetch<{ saved: boolean }>(`/posts/${encodeURIComponent(postId)}/save`, {
    method: 'POST',
  });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: feedKeys.all }),
    queryClient.invalidateQueries({ queryKey: profileKeys.saved }),
    queryClient.invalidateQueries({ queryKey: contentKeys.detail(postId) }),
  ]);
  return result;
}

export async function toggleFollow(
  creatorId: string,
  currentlyFollowing = false,
  currentFollowerCount = 0,
): Promise<{ following: boolean; followerCount: number }> {
  if (subscriberDemoMode)
    return {
      following: !currentlyFollowing,
      followerCount: currentFollowerCount + (currentlyFollowing ? -1 : 1),
    };
  const result = await apiFetch<{ following: boolean; followerCount: number }>(
    `/creators/${encodeURIComponent(creatorId)}/follow`,
    { method: 'POST' },
  );
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: creatorKeys.all }),
    queryClient.invalidateQueries({ queryKey: creatorKeys.detail(creatorId) }),
    queryClient.invalidateQueries({ queryKey: feedKeys.all }),
  ]);
  return result;
}

export async function addComment(postId: string, text: string): Promise<void> {
  if (!text.trim()) throw new ApiError(400, 'BAD_REQUEST', 'Write a comment first.');
  if (subscriberDemoMode) return;
  await apiFetch(`/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'POST',
    body: { text: text.trim() },
  });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: contentKeys.detail(postId) }),
    queryClient.invalidateQueries({ queryKey: feedKeys.all }),
  ]);
}

export async function getShareLink(
  postId: string,
): Promise<{ postId: string; url: string; deepLink: string }> {
  if (subscriberDemoMode) {
    return { postId, url: `/posts/${postId}`, deepLink: `contentplatform://content/${postId}` };
  }
  return apiFetch<{ postId: string; url: string; deepLink: string }>(
    `/posts/${encodeURIComponent(postId)}/share`,
  );
}

export async function reportTarget(input: {
  targetType: 'post' | 'comment' | 'user';
  targetId: string;
  reason: string;
}): Promise<void> {
  const reason = input.reason.trim();
  if (reason.length < 3)
    throw new ApiError(400, 'BAD_REQUEST', 'Describe the reason (at least 3 characters).');
  if (subscriberDemoMode) return;
  if (input.targetType === 'post') {
    await apiFetch(`/posts/${encodeURIComponent(input.targetId)}/report`, {
      method: 'POST',
      body: { reason },
    });
    return;
  }
  await apiFetch('/reports', {
    method: 'POST',
    body: { targetType: input.targetType, targetId: input.targetId, reason },
  });
}
