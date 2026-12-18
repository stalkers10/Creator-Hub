import { createHash } from 'node:crypto';
import { and, count, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import type { ModerationStatus, PostType } from '@content-platform/shared';

import { env } from '../../config/env';
import { db } from '../../db';
import {
  comments,
  creatorProfiles,
  likes,
  mediaAssets,
  posts,
  savedPosts,
  users,
  type MediaAsset,
  type Post,
} from '../../db/schema';
import { AppError, badRequest, notFound } from '../../lib/errors';
import { getEntitledCreatorIds } from './creator-access.service';
import { requireApprovedCreator } from '../subscriptions/subscriptions.service';
import type { CreatePostInput, UpdatePostInput } from './posts.schemas';

type Cursor = { createdAt: Date; id: string };
type VerifiedAsset = {
  publicId: string;
  mediaType: 'image' | 'video';
  format: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  duration: number | null;
  url: string;
};
type CreatorSummary = {
  id: string;
  displayName: string;
  profilePicture: string | null;
  userId?: string;
};
export type PostView = {
  id: string;
  type: PostType;
  caption: string | null;
  textContent: string | null;
  createdAt: string;
  updatedAt: string;
  moderationStatus: ModerationStatus;
  isPremium: boolean;
  viewerHasAccess: boolean;
  creator: CreatorSummary;
  media: { url: string; mediaType: 'image' | 'video'; duration: number | null }[];
  viewCount: number;
  likeCount: number;
  commentCount: number;
  isLiked: boolean;
  isSaved: boolean;
  previewText: string | null;
  previewImageUrl: string | null;
};

export function decodePostCursor(value?: string): Cursor | undefined {
  if (!value) return undefined;
  try {
    const [time, id, extra] = Buffer.from(value, 'base64url').toString().split('|');
    const createdAt = new Date(time ?? '');
    if (
      extra !== undefined ||
      !time ||
      !id ||
      !zodUuid(id) ||
      !Number.isFinite(createdAt.getTime())
    )
      throw new Error();
    return { createdAt, id };
  } catch {
    throw badRequest('Invalid post page cursor');
  }
}

function zodUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function encodePostCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
}

export async function requireActiveCreator(
  userId: string,
): Promise<typeof creatorProfiles.$inferSelect> {
  return requireApprovedCreator(userId);
}

/** Confirms an upload belongs to this creator and is stored as authenticated Cloudinary media. */
export async function verifyPostUpload(
  userId: string,
  publicId: string,
  expectedType: 'image' | 'video',
): Promise<VerifiedAsset> {
  const prefix = `creator_posts/${userId}/`;
  if (!publicId.startsWith(prefix) || !zodUuid(publicId.slice(prefix.length)))
    throw badRequest('Invalid uploaded media reference');
  const {
    CLOUDINARY_CLOUD_NAME: cloud,
    CLOUDINARY_API_KEY: key,
    CLOUDINARY_API_SECRET: secret,
  } = env;
  if (!cloud || !key || !secret)
    throw new AppError(
      503,
      'MEDIA_NOT_CONFIGURED',
      'Content uploads are not configured. Set the Cloudinary environment variables.',
    );
  const resourceType = expectedType;
  let response: Response;
  try {
    const encodedPublicId = publicId.split('/').map(encodeURIComponent).join('/');
    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/resources/${resourceType}/upload/${encodedPublicId}`;
    response = await fetch(url, {
      headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}` },
    });
  } catch {
    throw new AppError(
      502,
      'MEDIA_VERIFY_FAILED',
      'Could not verify the uploaded file with Cloudinary.',
    );
  }
  if (response.status === 404) throw badRequest('Uploaded media was not found');
  if (!response.ok)
    throw new AppError(
      502,
      'MEDIA_VERIFY_FAILED',
      'Could not verify the uploaded file with Cloudinary.',
    );
  const asset = (await response.json()) as {
    public_id?: string;
    resource_type?: string;
    type?: string;
    format?: string;
    bytes?: number;
    width?: number;
    height?: number;
    duration?: number;
    secure_url?: string;
  };
  const allowedFormats =
    expectedType === 'image' ? ['jpg', 'jpeg', 'png', 'webp'] : ['mp4', 'mov', 'webm'];
  const maxBytes = expectedType === 'image' ? 15 * 1024 * 1024 : 100 * 1024 * 1024;
  if (
    asset.public_id !== publicId ||
    asset.resource_type !== expectedType ||
    asset.type !== 'authenticated' ||
    !asset.format ||
    !allowedFormats.includes(asset.format.toLowerCase()) ||
    !asset.bytes ||
    asset.bytes > maxBytes ||
    !asset.secure_url?.startsWith(`https://res.cloudinary.com/${cloud}/`)
  ) {
    throw badRequest('The uploaded file type, size, or access configuration is invalid');
  }
  return {
    publicId,
    mediaType: expectedType,
    format: asset.format.toLowerCase(),
    fileSize: asset.bytes,
    width: asset.width ?? null,
    height: asset.height ?? null,
    duration: asset.duration === undefined ? null : Math.round(asset.duration),
    url: asset.secure_url,
  };
}

async function addMedia(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  postId: string,
  media: VerifiedAsset,
) {
  await tx.insert(mediaAssets).values({
    postId,
    cloudinaryPublicId: media.publicId,
    url: media.url,
    mediaType: media.mediaType,
    deliveryType: 'authenticated',
    format: media.format,
    fileSize: media.fileSize,
    duration: media.duration,
    width: media.width,
    height: media.height,
  });
}

export async function createPost(userId: string, input: CreatePostInput): Promise<PostView> {
  const creator = await requireActiveCreator(userId);
  const media = input.mediaPublicId
    ? await verifyPostUpload(userId, input.mediaPublicId, input.type as 'image' | 'video')
    : undefined;
  const created = await db.transaction(async (tx) => {
    const [post] = await tx
      .insert(posts)
      .values({
        creatorId: creator.id,
        type: input.type,
        caption: input.caption ?? null,
        textContent: input.type === 'text' ? (input.textContent ?? null) : null,
        isPremium: input.isPremium,
        moderationStatus: 'visible',
      })
      .returning();
    if (!post) throw new AppError(500, 'POST_CREATE_FAILED', 'Post could not be published');
    if (media) await addMedia(tx, post.id, media);
    return post;
  });
  const result = await getPost(userId, created.id);
  if (!result.post)
    throw new AppError(500, 'POST_READ_FAILED', 'Post was published but could not be loaded');
  return result.post;
}

export async function updatePost(
  userId: string,
  postId: string,
  input: UpdatePostInput,
): Promise<PostView> {
  const creator = await requireActiveCreator(userId);
  const [existing] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, postId), eq(posts.creatorId, creator.id)))
    .limit(1);
  if (!existing) throw notFound('Post not found');
  if (existing.type === 'text' && input.mediaPublicId)
    throw badRequest('Text posts cannot include media');
  const media = input.mediaPublicId
    ? await verifyPostUpload(userId, input.mediaPublicId, existing.type as 'image' | 'video')
    : undefined;
  const changes = {
    ...(input.caption !== undefined ? { caption: input.caption } : {}),
    ...(input.textContent !== undefined ? { textContent: input.textContent } : {}),
    ...(input.isPremium !== undefined ? { isPremium: input.isPremium } : {}),
    updatedAt: new Date(),
  };
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(posts)
      .set(changes)
      .where(and(eq(posts.id, postId), eq(posts.creatorId, creator.id)))
      .returning({ id: posts.id });
    if (!updated) throw notFound('Post not found');
    if (media) {
      await tx.delete(mediaAssets).where(eq(mediaAssets.postId, postId));
      await addMedia(tx, postId, media);
    }
  });
  const result = await getPost(userId, postId);
  if (!result.post)
    throw new AppError(500, 'POST_READ_FAILED', 'Post was saved but could not be loaded');
  return result.post;
}

export async function deletePost(userId: string, postId: string): Promise<void> {
  const creator = await requireActiveCreator(userId);
  const [deleted] = await db
    .delete(posts)
    .where(and(eq(posts.id, postId), eq(posts.creatorId, creator.id)))
    .returning({ id: posts.id });
  if (!deleted) throw notFound('Post not found');
}

function signedDeliveryUrl(asset: MediaAsset): string {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_SECRET: secret } = env;
  if (asset.deliveryType !== 'authenticated') return '';
  if (!cloud || !secret || !asset.format)
    throw new AppError(503, 'MEDIA_NOT_CONFIGURED', 'Media delivery is not configured.');
  const extension = `${asset.cloudinaryPublicId}.${asset.format}`;
  const signature = createHash('sha1')
    .update(`${extension}${secret}`)
    .digest('base64url')
    .slice(0, 8);
  const resourceType = asset.mediaType === 'video' ? 'video' : 'image';
  const pathId =
    asset.cloudinaryPublicId.split('/').map(encodeURIComponent).join('/') +
    `.${encodeURIComponent(asset.format)}`;
  return `https://res.cloudinary.com/${encodeURIComponent(cloud)}/${resourceType}/authenticated/s--${signature}--/${pathId}`;
}

async function serializePage(rows: { post: Post; creator: CreatorSummary }[], viewerId?: string) {
  const postIds = rows.map(({ post }) => post.id);
  const creatorIds = [...new Set(rows.map(({ post }) => post.creatorId))];
  if (!postIds.length) return [] as PostView[];
  const [assets, likeCounts, commentCounts, viewerLikes, viewerSaves, creatorEntitlements] =
    await Promise.all([
      db.select().from(mediaAssets).where(inArray(mediaAssets.postId, postIds)),
      db
        .select({ postId: likes.postId, value: count() })
        .from(likes)
        .where(inArray(likes.postId, postIds))
        .groupBy(likes.postId),
      db
        .select({ postId: comments.postId, value: count() })
        .from(comments)
        .where(inArray(comments.postId, postIds))
        .groupBy(comments.postId),
      viewerId
        ? db
            .select({ postId: likes.postId })
            .from(likes)
            .where(and(eq(likes.userId, viewerId), inArray(likes.postId, postIds)))
        : Promise.resolve([]),
      viewerId
        ? db
            .select({ postId: savedPosts.postId })
            .from(savedPosts)
            .where(and(eq(savedPosts.userId, viewerId), inArray(savedPosts.postId, postIds)))
        : Promise.resolve([]),
      viewerId ? getEntitledCreatorIds(viewerId, creatorIds) : Promise.resolve(new Set<string>()),
    ]);
  const assetMap = new Map<string, MediaAsset[]>();
  for (const asset of assets)
    assetMap.set(asset.postId, [...(assetMap.get(asset.postId) ?? []), asset]);
  const likesByPost = new Map(likeCounts.map((item) => [item.postId, item.value]));
  const commentsByPost = new Map(commentCounts.map((item) => [item.postId, item.value]));
  const liked = new Set(viewerLikes.map((item) => item.postId));
  const saved = new Set(viewerSaves.map((item) => item.postId));
  return Promise.all(
    rows.map(async ({ post, creator }) => {
      const canAccess =
        !post.isPremium ||
        Boolean(
          viewerId && (creator.userId === viewerId || creatorEntitlements.has(post.creatorId)),
        );
      const authorized = !post.isPremium || canAccess;
      const postMedia = authorized ? (assetMap.get(post.id) ?? []) : [];
      return {
        id: post.id,
        type: post.type,
        caption: authorized ? post.caption : null,
        textContent: authorized ? post.textContent : null,
        createdAt: post.createdAt.toISOString(),
        updatedAt: post.updatedAt.toISOString(),
        moderationStatus: post.moderationStatus,
        isPremium: post.isPremium,
        viewerHasAccess: authorized,
        creator: {
          id: creator.id,
          displayName: creator.displayName,
          profilePicture: creator.profilePicture,
        },
        media: await Promise.all(
          postMedia
            .filter((asset) => asset.deliveryType === 'authenticated' && asset.format)
            .map(async (asset) => ({
              url: signedDeliveryUrl(asset),
              mediaType: asset.mediaType,
              duration: asset.duration,
            })),
        ),
        viewCount: post.viewCount,
        likeCount: likesByPost.get(post.id) ?? 0,
        commentCount: commentsByPost.get(post.id) ?? 0,
        isLiked: liked.has(post.id),
        isSaved: saved.has(post.id),
        previewText: post.isPremium && !authorized ? 'Members only' : null,
        previewImageUrl: null,
      } satisfies PostView;
    }),
  );
}

export async function listPosts(
  input: { creatorId?: string; cursor?: string; limit: number; following?: boolean },
  viewerId?: string,
  ownOnly = false,
) {
  const cursor = decodePostCursor(input.cursor);
  const conditions = [];
  if (input.creatorId) conditions.push(eq(posts.creatorId, input.creatorId));
  if (!ownOnly) conditions.push(eq(posts.moderationStatus, 'visible'), eq(users.status, 'active'));
  if (input.following)
    conditions.push(
      viewerId
        ? sql`EXISTS (SELECT 1 FROM follows WHERE follows.follower_id = ${viewerId}::uuid AND follows.creator_id = ${posts.creatorId})`
        : sql`false`,
    );
  if (cursor)
    conditions.push(
      or(
        lt(posts.createdAt, cursor.createdAt),
        and(eq(posts.createdAt, cursor.createdAt), lt(posts.id, cursor.id)),
      )!,
    );
  if (ownOnly && viewerId) {
    const creator = await requireActiveCreator(viewerId);
    conditions.push(eq(posts.creatorId, creator.id));
  }
  const rows = await db
    .select({
      post: posts,
      creator: {
        id: creatorProfiles.id,
        userId: creatorProfiles.userId,
        displayName: creatorProfiles.displayName,
        profilePicture: creatorProfiles.profilePicture,
      },
    })
    .from(posts)
    .innerJoin(creatorProfiles, eq(creatorProfiles.id, posts.creatorId))
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(and(...conditions))
    .orderBy(desc(posts.createdAt), desc(posts.id))
    .limit(input.limit + 1);
  const hasMore = rows.length > input.limit;
  const pageRows = rows.slice(0, input.limit);
  const last = pageRows.at(-1)?.post;
  const serialized = await serializePage(pageRows, viewerId);
  return {
    posts: serialized,
    nextCursor: hasMore && last ? encodePostCursor(last.createdAt, last.id) : null,
  };
}

export async function getPost(userId: string | undefined, postId: string, recordView = false) {
  const [row] = await db
    .select({
      post: posts,
      creator: {
        id: creatorProfiles.id,
        userId: creatorProfiles.userId,
        displayName: creatorProfiles.displayName,
        profilePicture: creatorProfiles.profilePicture,
      },
      userStatus: users.status,
    })
    .from(posts)
    .innerJoin(creatorProfiles, eq(creatorProfiles.id, posts.creatorId))
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(posts.id, postId))
    .limit(1);
  if (!row || row.userStatus !== 'active') throw notFound('Post not found');
  const owner = Boolean(userId && userId === row.creator.userId);
  if (row.post.moderationStatus !== 'visible' && !owner) throw notFound('Post not found');

  let postRecord = row.post;
  if (recordView && row.post.moderationStatus === 'visible' && !owner) {
    const [updated] = await db
      .update(posts)
      .set({ viewCount: sql`${posts.viewCount} + 1` })
      .where(eq(posts.id, postId))
      .returning();
    if (updated) postRecord = updated;
  }

  const [post] = await serializePage(
    [
      {
        post: postRecord,
        creator: {
          id: row.creator.id,
          userId: row.creator.userId,
          displayName: row.creator.displayName,
          profilePicture: row.creator.profilePicture,
        },
      },
    ],
    userId,
  );
  const commentsList = post?.viewerHasAccess
    ? await db
        .select({
          id: comments.id,
          userName: users.name,
          message: comments.text,
          createdAt: comments.createdAt,
        })
        .from(comments)
        .innerJoin(users, eq(users.id, comments.userId))
        .where(eq(comments.postId, postId))
        .orderBy(desc(comments.createdAt))
        .limit(50)
    : [];
  return {
    post,
    comments: commentsList.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
  };
}

export async function publishCreatedPost(userId: string, input: CreatePostInput) {
  return createPost(userId, input);
}

export async function patchOwnedPost(userId: string, postId: string, input: UpdatePostInput) {
  return updatePost(userId, postId, input);
}

export async function getOwnedPostPage(userId: string, cursor?: string, limit = 20) {
  return listPosts({ cursor, limit }, userId, true);
}

/** FR37: list posts saved by the authenticated user, newest saved first. */
export async function listSavedPosts(userId: string, limit = 50): Promise<PostView[]> {
  const rows = await db
    .select({
      post: posts,
      creator: {
        id: creatorProfiles.id,
        userId: creatorProfiles.userId,
        displayName: creatorProfiles.displayName,
        profilePicture: creatorProfiles.profilePicture,
      },
    })
    .from(savedPosts)
    .innerJoin(posts, eq(posts.id, savedPosts.postId))
    .innerJoin(creatorProfiles, eq(creatorProfiles.id, posts.creatorId))
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(
      and(
        eq(savedPosts.userId, userId),
        eq(posts.moderationStatus, 'visible'),
        eq(users.status, 'active'),
      ),
    )
    .orderBy(desc(savedPosts.savedAt))
    .limit(limit);

  return serializePage(rows, userId);
}

/** FR38: return a canonical shareable link for a visible post. */
export async function getPostShareLink(
  postId: string,
): Promise<{ postId: string; url: string; deepLink: string }> {
  const [row] = await db
    .select({ id: posts.id, moderationStatus: posts.moderationStatus, userStatus: users.status })
    .from(posts)
    .innerJoin(creatorProfiles, eq(creatorProfiles.id, posts.creatorId))
    .innerJoin(users, eq(users.id, creatorProfiles.userId))
    .where(eq(posts.id, postId))
    .limit(1);

  if (!row || row.moderationStatus !== 'visible' || row.userStatus !== 'active') {
    throw notFound('Post not found');
  }

  return {
    postId: row.id,
    url: `/posts/${row.id}`,
    deepLink: `contentplatform://content/${row.id}`,
  };
}
