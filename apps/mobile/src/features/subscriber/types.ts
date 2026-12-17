import type { FeedPost, NotificationType, SubscriptionStatus } from '@content-platform/shared';

export type HomeFilter = 'for-you' | 'following';

export interface CreatorSummary {
  id: string;
  displayName: string;
  profilePicture: string | null;
  coverImage?: string | null;
  bio?: string | null;
  category?: string | null;
  followerCount?: number;
  isFollowing?: boolean;
  username?: string | null;
  socialLinks?: Record<string, string>;
  publishedPostCount?: number;
}

export interface StorySummary {
  id: string;
  creator: CreatorSummary;
  thumbnailUrl: string;
  imageUrl?: string;
  caption?: string;
  viewed: boolean;
}

export interface SubscriberPost extends FeedPost {
  updatedAt?: string;
  moderationStatus?: 'visible' | 'hidden' | 'removed';
  isPremium: boolean;
  viewerHasAccess: boolean;
  likeCount: number;
  commentCount: number;
  isLiked: boolean;
  isSaved: boolean;
  /** Locked posts contain only a safe preview; never include protected media here. */
  previewText?: string | null;
  previewImageUrl?: string | null;
}

export interface FeedResponse {
  posts: SubscriberPost[];
  nextCursor: string | null;
  stories: StorySummary[];
}

export interface CreatorPlan {
  id: string;
  name: string;
  durationDays: number;
  priceXaf: number;
  price?: number;
  currency?: 'XAF' | 'USD';
  billingInterval?: 'monthly' | 'yearly';
  description?: string | null;
  benefits?: string[];
  isActive?: boolean;
  subscriberCount?: number;
}

export interface CreatorProfileResponse {
  creator: CreatorSummary;
  plans: CreatorPlan[];
  posts: SubscriberPost[];
  postsNextCursor?: string | null;
}

export interface Membership {
  id: string;
  creator: Omit<CreatorSummary, 'id'> & { id: string | null };
  plan: CreatorPlan;
  status: SubscriptionStatus;
  startDate: string | null;
  endDate: string | null;
  renewalDate: string | null;
  cancelAtPeriodEnd?: boolean;
  cancelledAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface MembershipsResponse { subscriptions: Membership[] }

export interface SubscriberNotification {
  id: string;
  type: NotificationType;
  message: string;
  createdAt: string;
  isRead: boolean;
  creator: CreatorSummary | null;
  postId: string | null;
}

export interface NotificationsResponse { notifications: SubscriberNotification[] }

export interface CommentSummary {
  id: string;
  userName: string;
  message: string;
  createdAt: string;
}

export interface PostDetailResponse { post: SubscriberPost; comments: CommentSummary[] }
