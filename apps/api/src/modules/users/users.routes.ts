import { Router } from 'express';

import { todo } from '../../lib/not-implemented';
import { requireAuth } from '../../middleware/auth';
import { getMe, getPublicUserProfile, patchMe, patchMyPassword, patchMyPreferences } from './users.controller';

export const usersRoutes: Router = Router();

usersRoutes.get('/me', requireAuth, getMe);
usersRoutes.patch('/me', requireAuth, patchMe);
usersRoutes.patch('/me/preferences', requireAuth, patchMyPreferences);
usersRoutes.patch('/me/password', requireAuth, patchMyPassword);
usersRoutes.patch('/me/creator-mode', requireAuth, todo('FR5 switch creator mode on or off'));
usersRoutes.get('/:id', getPublicUserProfile);
