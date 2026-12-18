import { Router } from 'express';
import { unauthorized } from '../../lib/errors';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth';
import {
  createPostSchema,
  listPostsQuerySchema,
  postIdParamsSchema,
  updatePostSchema,
} from './posts.schemas';
import {
  createPost,
  deletePost,
  getOwnedPostPage,
  getPost,
  getPostShareLink,
  listPosts,
  listSavedPosts,
  updatePost,
} from './posts.service';

export const postsRoutes: Router = Router();

postsRoutes.post('/', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = createPostSchema.parse(req.body);
  res.status(201).json({ post: await createPost(req.user.id, input) });
});

postsRoutes.get('/me', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const query = listPostsQuerySchema.omit({ creatorId: true }).parse(req.query);
  res.json(await getOwnedPostPage(req.user.id, query.cursor, query.limit));
});

/** FR37: list saved posts for the authenticated user. */
postsRoutes.get('/saved', requireAuth, async (req, res) => {
  if (!req.user) throw unauthorized();
  res.json({ posts: await listSavedPosts(req.user.id) });
});

postsRoutes.get('/', optionalAuth, async (req, res) => {
  const query = listPostsQuerySchema.parse(req.query);
  res.json(await listPosts(query, req.user?.id));
});

/** FR38: shareable link for a visible post. */
postsRoutes.get('/:id/share', async (req, res) => {
  const { id } = postIdParamsSchema.parse(req.params);
  res.json(await getPostShareLink(id));
});

postsRoutes.get('/:id', optionalAuth, async (req, res) => {
  const { id } = postIdParamsSchema.parse(req.params);
  res.json(await getPost(req.user?.id, id, true));
});

postsRoutes.patch('/:id', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const { id } = postIdParamsSchema.parse(req.params);
  const input = updatePostSchema.parse(req.body);
  res.json({ post: await updatePost(req.user.id, id, input) });
});

postsRoutes.delete('/:id', requireAuth, requireRole('creator'), async (req, res) => {
  if (!req.user) throw unauthorized();
  const { id } = postIdParamsSchema.parse(req.params);
  await deletePost(req.user.id, id);
  res.status(204).end();
});
