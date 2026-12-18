import { Router } from 'express';

import { requireAuth } from '../../middleware/auth';
import {
  getMe,
  getPublicUserProfile,
  patchCreatorMode,
  patchMe,
  patchMyPassword,
  patchMyPreferences,
} from './users.controller';

export const usersRoutes: Router = Router();

usersRoutes.get('/me', requireAuth, getMe);
usersRoutes.patch('/me', requireAuth, patchMe);
usersRoutes.put('/me', requireAuth, patchMe);
usersRoutes.patch('/me/preferences', requireAuth, patchMyPreferences);
usersRoutes.patch('/me/password', requireAuth, patchMyPassword);
usersRoutes.patch('/me/creator-mode', requireAuth, patchCreatorMode);
usersRoutes.get('/:id', getPublicUserProfile);
