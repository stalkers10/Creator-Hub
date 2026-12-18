import { ApiError } from '@/api/client';
import type { SubscriberPost } from './types';

/** Fail closed until the API returns explicit entitlement fields and omits locked media. */
export function assertSafeSubscriberPosts(value: unknown): asserts value is SubscriberPost[] {
  if (!Array.isArray(value)) throw invalidContentResponse();
  for (const item of value) {
    if (!item || typeof item !== 'object') throw invalidContentResponse();
    const post = item as Record<string, unknown>;
    if (
      typeof post.isPremium !== 'boolean' ||
      typeof post.viewerHasAccess !== 'boolean' ||
      !Array.isArray(post.media)
    ) {
      throw new ApiError(
        502,
        'UNSAFE_CONTENT_RESPONSE',
        'The API did not provide premium access information. Content is hidden until the server authorizes access.',
      );
    }
    if (
      post.isPremium &&
      !post.viewerHasAccess &&
      (post.media.length > 0 || post.textContent != null || post.caption != null)
    ) {
      throw new ApiError(
        502,
        'UNSAFE_CONTENT_RESPONSE',
        'The API returned protected post fields without access. Content is hidden.',
      );
    }
  }
}

function invalidContentResponse() {
  return new ApiError(
    502,
    'INVALID_CONTENT_RESPONSE',
    'The API returned an invalid content response.',
  );
}
