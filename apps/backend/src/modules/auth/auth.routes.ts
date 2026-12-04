import { Router } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
} from '@insurecore/validation';
import { authenticate } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { sendSuccess } from '../../utils/response';
import { authService } from './auth.service';

export const authRouter = Router();

authRouter.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const result = await authService.register(req.body, req.requestId, req.ip);
    return sendSuccess(req, res, result, 201);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const result = await authService.login(
      req.body.email,
      req.body.password,
      req.requestId,
      req.ip,
      req.header('user-agent')
    );
    return sendSuccess(req, res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/refresh', validateBody(refreshTokenSchema), async (req, res, next) => {
  try {
    const result = await authService.refresh(req.body.refreshToken, req.requestId, req.ip);
    return sendSuccess(req, res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/logout', authenticate, async (req, res, next) => {
  try {
    const result = await authService.logout(req.user!.id, req.user!.sessionId, req.requestId, req.ip);
    return sendSuccess(req, res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/forgot-password', validateBody(forgotPasswordSchema), async (req, res, next) => {
  try {
    const result = await authService.forgotPassword(req.body.email, req.requestId);
    return sendSuccess(req, res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/reset-password', validateBody(resetPasswordSchema), async (req, res, next) => {
  try {
    const result = await authService.resetPassword(req.body.token, req.body.newPassword, req.requestId);
    return sendSuccess(req, res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const result = await authService.getMe(req.user!.id);
    return sendSuccess(req, res, result);
  } catch (err) {
    return next(err);
  }
});
