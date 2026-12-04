import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { param, sendSuccess } from '../../utils/response';
import { notificationsService } from './notifications.service';

export const notificationsRouter = Router();

notificationsRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const items = await notificationsService.listForUser(req.user!.id);
    return sendSuccess(req, res, items);
  } catch (err) {
    return next(err);
  }
});

notificationsRouter.patch('/:id/read', authenticate, async (req, res, next) => {
  try {
    await notificationsService.markRead(param(req, 'id'), req.user!.id);
    return sendSuccess(req, res, { read: true });
  } catch (err) {
    return next(err);
  }
});
