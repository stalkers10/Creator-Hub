import type {
  CreatorProfileResponse,
  FeedResponse,
  MembershipsResponse,
  NotificationsResponse,
  PostDetailResponse,
  CreatorSummary,
} from './types';

const creators: CreatorSummary[] = [
  {
    id: 'creator-ama',
    displayName: 'Ama N.',
    profilePicture:
      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=160&h=160&fit=crop&crop=faces',
    coverImage:
      'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?w=1000&h=500&fit=crop',
    bio: 'Painter and storyteller sharing color, process and little moments from my studio.',
    category: 'Art & Design',
    followerCount: 12800,
    isFollowing: true,
  },
  {
    id: 'creator-malik',
    displayName: 'Malik Cooks',
    profilePicture:
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=160&h=160&fit=crop&crop=faces',
    coverImage: 'https://images.unsplash.com/photo-1556911220-bff31c812dba?w=1000&h=500&fit=crop',
    bio: 'Everyday recipes with a Cameroonian twist.',
    category: 'Food',
    followerCount: 8450,
    isFollowing: true,
  },
  {
    id: 'creator-nia',
    displayName: 'Nia Frames',
    profilePicture:
      'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=160&h=160&fit=crop&crop=faces',
    coverImage:
      'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1000&h=500&fit=crop',
    bio: 'Photographer finding the extraordinary in ordinary places.',
    category: 'Photography',
    followerCount: 6200,
    isFollowing: false,
  },
  {
    id: 'creator-jo',
    displayName: 'Jo Makes',
    profilePicture:
      'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=160&h=160&fit=crop&crop=faces',
    coverImage:
      'https://images.unsplash.com/photo-1455390582262-044cdead277a?w=1000&h=500&fit=crop',
    bio: 'Illustrator, journal keeper and maker of useful things.',
    category: 'Illustration',
    followerCount: 3970,
    isFollowing: false,
  },
];

const posts = [
  {
    id: 'post-ama-1',
    type: 'image' as const,
    caption: 'A little color for your Tuesday. This one started with a happy accident.',
    textContent: null,
    createdAt: '2026-11-25T10:30:00.000Z',
    creator: {
      id: creators[0]!.id,
      displayName: creators[0]!.displayName,
      profilePicture: creators[0]!.profilePicture,
    },
    media: [
      {
        url: 'https://images.unsplash.com/photo-1541961017774-22349e4a1262?w=1100&h=900&fit=crop',
        mediaType: 'image' as const,
        duration: null,
      },
    ],
    isPremium: false,
    viewerHasAccess: true,
    likeCount: 248,
    commentCount: 18,
    isLiked: true,
    isSaved: false,
    previewText: null,
  },
  {
    id: 'post-malik-1',
    type: 'video' as const,
    caption: 'The secret to crisp plantain? A little patience and a hot pan 🍌',
    textContent: null,
    createdAt: '2026-11-24T18:00:00.000Z',
    creator: {
      id: creators[1]!.id,
      displayName: creators[1]!.displayName,
      profilePicture: creators[1]!.profilePicture,
    },
    media: [
      {
        url: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=1100&h=900&fit=crop',
        mediaType: 'video' as const,
        duration: 42,
      },
    ],
    isPremium: false,
    viewerHasAccess: true,
    likeCount: 96,
    commentCount: 7,
    isLiked: false,
    isSaved: true,
    previewText: null,
  },
  {
    id: 'post-ama-premium',
    type: 'image' as const,
    caption: null,
    textContent: null,
    createdAt: '2026-11-23T13:15:00.000Z',
    creator: {
      id: creators[0]!.id,
      displayName: creators[0]!.displayName,
      profilePicture: creators[0]!.profilePicture,
    },
    // This is a public teaser image only. The protected media URL is deliberately absent.
    media: [],
    previewImageUrl:
      'https://images.unsplash.com/photo-1513364776144-60967b0f800f?w=1100&h=900&fit=crop',
    isPremium: true,
    viewerHasAccess: false,
    likeCount: 62,
    commentCount: 4,
    isLiked: false,
    isSaved: false,
    previewText: 'A small preview from Ama’s members-only studio notes.',
  },
];

export const mockFeed: FeedResponse = {
  posts,
  nextCursor: null,
  stories: creators.map((creator, index) => ({
    id: `story-${creator.id}`,
    creator,
    thumbnailUrl: creator.profilePicture ?? '',
    imageUrl: creator.coverImage ?? creator.profilePicture ?? '',
    caption: [
      'A little studio moment ✨',
      'Today’s kitchen notes 🍲',
      'Light finding its way in',
      'A sketch in progress',
    ][index],
    viewed: index === 2,
  })),
};

export const mockPlans = [
  { id: 'plan-monthly', name: 'Monthly membership', durationDays: 30, priceXaf: 2500 },
  { id: 'plan-yearly', name: 'Annual membership', durationDays: 365, priceXaf: 24000 },
];

export const mockCreatorProfiles: Record<string, CreatorProfileResponse> = Object.fromEntries(
  creators.map((creator) => [
    creator.id,
    {
      creator,
      plans: mockPlans,
      posts: posts.filter((post) => post.creator.id === creator.id),
    },
  ]),
) as Record<string, CreatorProfileResponse>;

export const mockMemberships: MembershipsResponse = {
  subscriptions: [
    {
      id: 'membership-1',
      creator: creators[0]!,
      plan: mockPlans[0]!,
      status: 'active',
      startDate: '2026-11-01T00:00:00.000Z',
      endDate: '2026-12-01T00:00:00.000Z',
      renewalDate: '2026-12-01T00:00:00.000Z',
    },
  ],
};

export const mockNotifications: NotificationsResponse = {
  notifications: [
    {
      id: 'notification-1',
      type: 'new_follower',
      message: 'started following you.',
      createdAt: '2026-11-26T08:00:00.000Z',
      isRead: false,
      creator: creators[2]!,
      postId: null,
    },
    {
      id: 'notification-2',
      type: 'post_liked',
      message: 'liked a post you saved.',
      createdAt: '2026-11-25T18:20:00.000Z',
      isRead: false,
      creator: creators[1]!,
      postId: 'post-malik-1',
    },
    {
      id: 'notification-3',
      type: 'subscription_reminder',
      message: 'Your membership renews in five days.',
      createdAt: '2026-11-24T09:00:00.000Z',
      isRead: true,
      creator: creators[0]!,
      postId: null,
    },
  ],
};

export const mockPostDetails: Record<string, PostDetailResponse> = Object.fromEntries(
  posts.map((post) => [
    post.id,
    {
      post,
      comments: [
        {
          id: `${post.id}-comment-1`,
          userName: 'Tari',
          message: 'This made my day 💜',
          createdAt: '2026-11-25T11:00:00.000Z',
        },
        {
          id: `${post.id}-comment-2`,
          userName: 'Mina',
          message: 'Love seeing how this came together!',
          createdAt: '2026-11-25T11:20:00.000Z',
        },
      ],
    },
  ]),
) as Record<string, PostDetailResponse>;

export const mockSubscriberProfile = {
  name: 'Alex Morgan',
  email: 'alex@example.com',
  profilePicture: null as string | null,
};

export const getMockCreator = (id: string) => mockCreatorProfiles[id];
export const getMockPost = (id: string) => mockPostDetails[id];
