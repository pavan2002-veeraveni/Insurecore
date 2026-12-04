import { Router } from 'express';
import { RoleName } from '@insurecore/shared-types';
import { createSettlementSchema, processSettlementSchema } from '@insurecore/validation';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { buildPaginationMeta, param, sendSuccess } from '../../utils/response';
import { settlementsService } from './settlements.service';

export const settlementsRouter = Router();

settlementsRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const { items, total } = await settlementsService.listSettlements(req.user!, page, limit, status);
    return sendSuccess(req, res, items, 200, buildPaginationMeta(page, limit, total));
  } catch (err) {
    return next(err);
  }
});

settlementsRouter.post(
  '/',
  authenticate,
  authorizeRoles(RoleName.CLAIMS_OFFICER, RoleName.FINANCE_OFFICER, RoleName.ADMIN),
  validateBody(createSettlementSchema),
  async (req, res, next) => {
    try {
      const settlement = await settlementsService.initiateSettlement(
        req.body,
        req.user!,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, settlement, 201);
    } catch (err) {
      return next(err);
    }
  }
);

settlementsRouter.get('/:id', authenticate, async (req, res, next) => {
  try {
    const settlement = await settlementsService.getSettlementById(param(req, 'id'), req.user!);
    return sendSuccess(req, res, settlement);
  } catch (err) {
    return next(err);
  }
});

settlementsRouter.post(
  '/:id/process',
  authenticate,
  authorizeRoles(RoleName.FINANCE_OFFICER, RoleName.ADMIN),
  validateBody(processSettlementSchema),
  async (req, res, next) => {
    try {
      const idempotencyKey = req.header('Idempotency-Key');
      const result = await settlementsService.processSettlement(
        param(req, 'id'),
        req.body,
        req.user!,
        idempotencyKey,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, result);
    } catch (err) {
      return next(err);
    }
  }
);
