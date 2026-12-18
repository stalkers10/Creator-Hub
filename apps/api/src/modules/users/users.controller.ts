import type { RequestHandler } from 'express';

import { unauthorized } from '../../lib/errors';
import {
  changeCurrentUserPassword,
  getCurrentUserProfile,
  getPublicProfile,
  setCreatorMode,
  updateCurrentUserPreferences,
  updateCurrentUserProfile,
} from './users.service';
import {
  changePasswordSchema,
  creatorModeSchema,
  updatePreferencesSchema,
  updateProfileSchema,
  userIdParamsSchema,
} from './users.schemas';

export const getMe: RequestHandler = async (req, res) => {
  if (!req.user) throw unauthorized();
  res.json({ user: await getCurrentUserProfile(req.user.id) });
};

export const getPublicUserProfile: RequestHandler = async (req, res) => {
  const { id } = userIdParamsSchema.parse(req.params);
  res.json({ user: await getPublicProfile(id) });
};

export const patchMe: RequestHandler = async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = updateProfileSchema.parse(req.body);
  res.json({ user: await updateCurrentUserProfile(req.user.id, input) });
};

export const patchMyPreferences: RequestHandler = async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = updatePreferencesSchema.parse(req.body);
  res.json({ preferences: await updateCurrentUserPreferences(req.user.id, input) });
};

export const patchMyPassword: RequestHandler = async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = changePasswordSchema.parse(req.body);
  await changeCurrentUserPassword(req.user.id, input);
  res.status(204).end();
};

export const patchCreatorMode: RequestHandler = async (req, res) => {
  if (!req.user) throw unauthorized();
  const input = creatorModeSchema.parse(req.body);
  res.json(await setCreatorMode(req.user.id, input));
};
