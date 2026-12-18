import type { PostType } from './constants';

/** Shape of every error returned by the API. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: AccountRole;
  /** @deprecated Use role. Retained during the mobile client transition. */
  isCreator: boolean;
  /** @deprecated Use role. Retained during the mobile client transition. */
  isAdmin: boolean;
}

export type AccountRole = 'subscriber' | 'creator' | 'admin';

export interface LoginRequest {
  email: string;
  password: string;
}
export interface ForgotPasswordRequest {
  email: string;
}
export interface ResetPasswordRequest {
  token: string;
  password: string;
}
export interface MessageResponse {
  message: string;
}
export interface UserPreferences {
  pushNotifications: boolean;
  emailUpdates: boolean;
}
export interface CurrentUserProfile {
  id: string;
  name: string;
  email: string;
  role: AccountRole;
  bio: string | null;
  profilePicture: string | null;
  username?: string | null;
  createdAt: string;
  preferences: UserPreferences;
  creatorStats?: CreatorProfileStats;
  subscriberStats?: SubscriberProfileStats;
  creatorProfile?: CreatorProfileDetails;
}
export interface CreatorProfileDetails {
  displayName: string;
  username: string | null;
  coverImage: string | null;
  category: string | null;
  socialLinks: Record<string, string>;
}
export interface CreatorProfileStats {
  publishedPostCount: number;
  followerCount: number;
}
export interface SubscriberProfileStats {
  activeSubscriptionCount: number;
  followedCreatorCount: number;
}
export interface PublicUserProfile {
  id: string;
  name: string;
  role: AccountRole;
  bio: string | null;
  profilePicture: string | null;
  username?: string | null;
  createdAt?: string;
}
export interface UpdateProfileRequest {
  name?: string;
  bio?: string | null;
  profilePicturePublicId?: string;
  username?: string | null;
}
export interface UpdateCreatorProfileRequest {
  displayName?: string;
  username?: string | null;
  bio?: string | null;
  category?: string | null;
  coverImage?: string | null;
  socialLinks?: Record<string, string>;
}
export interface UpdatePreferencesRequest {
  pushNotifications?: boolean;
  emailUpdates?: boolean;
}
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}
export interface RegistrationRequest {
  name: string;
  email: string;
  password: string;
  role: 'subscriber' | 'creator';
}
export interface AuthenticationState {
  status: 'loading' | 'authenticated' | 'unauthenticated';
  user: PublicUser | null;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

/** Free daily viewing time, returned with the feed and by the usage endpoints. */
export interface QuotaStatus {
  /** True when the user has an active subscription (no limit applies). */
  unlimited: boolean;
  remainingSeconds: number | null;
  dailyLimitSeconds: number | null;
  /** When the free time comes back (ISO date string). */
  resetsAt: string | null;
}

export interface FeedPost {
  id: string;
  type: PostType;
  caption: string | null;
  textContent: string | null;
  createdAt: string;
  creator: { id: string; displayName: string; profilePicture: string | null };
  media: { url: string; mediaType: 'image' | 'video'; duration: number | null }[];
}

export interface FeedResponse {
  posts: FeedPost[];
  nextCursor: string | null;
  quota: QuotaStatus;
}
