import { Router } from 'express';

import { validate } from '../../middleware/validate';
import { optionalAuth } from '../../middleware/auth';
import { quotaGuard } from '../../middleware/quota-guard';
import { listPosts } from '../posts/posts.service';
import { listPostsQuerySchema } from '../posts/posts.schemas';

export const feedRoutes: Router = Router();

feedRoutes.get(
  '/',
  optionalAuth,
  validate({ query: listPostsQuerySchema }),
  quotaGuard,
  async (req, res) => {
    const query = listPostsQuerySchema.parse(req.query);
    const result = await listPosts(query, req.user?.id);
    res.json({ ...result, stories: [], quota: res.locals.quota });
  },
);
