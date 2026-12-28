import { Router } from 'express';

import { verificationRoutes } from './verification.routes';
import { validate } from '../../middleware/validate';
import {
  passwordResetAttemptRateLimit,
  passwordResetRateLimit,
} from '../../middleware/password-reset-rate-limit';
import * as controller from './auth.controller';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from './auth.schemas';

export const authRoutes: Router = Router();

authRoutes.use('/verification', verificationRoutes);
authRoutes.post('/register', validate({ body: registerSchema }), controller.register);
authRoutes.post('/login', validate({ body: loginSchema }), controller.login);
authRoutes.post('/logout', controller.logout);
authRoutes.post(
  '/forgot-password',
  passwordResetRateLimit,
  validate({ body: forgotPasswordSchema }),
  controller.forgotPassword,
);
authRoutes.post(
  '/reset-password',
  passwordResetAttemptRateLimit,
  validate({ body: resetPasswordSchema }),
  controller.resetPassword,
);
