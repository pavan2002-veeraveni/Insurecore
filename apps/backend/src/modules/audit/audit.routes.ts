import { Router } from 'express';
import { RoleName } from '@insurecore/shared-types';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { buildPaginationMeta, sendSuccess } from '../../utils/response';
import { auditService } from './audit.service';

export const auditRouter = Router();

auditRouter.get(
  '/',
  authenticate,
  authorizeRoles(RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
      const { items, total } = await auditService.list({
        page,
        limit,
        entityType: typeof req.query.entityType === 'string' ? req.query.entityType : undefined,
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
        actorId: typeof req.query.actorId === 'string' ? req.query.actorId : undefined,
      });
      return sendSuccess(req, res, items, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      return next(err);
    }
  }
);
