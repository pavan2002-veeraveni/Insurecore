import { Router } from 'express';
import { RoleName } from '@insurecore/shared-types';
import { createQuoteSchema } from '@insurecore/validation';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { buildPaginationMeta, param, sendSuccess } from '../../utils/response';
import { quotesService } from './quotes.service';

export const quotesRouter = Router();

quotesRouter.post(
  '/',
  authenticate,
  authorizeRoles(RoleName.POLICYHOLDER, RoleName.AGENT, RoleName.ADMIN),
  validateBody(createQuoteSchema),
  async (req, res, next) => {
    try {
      const quote = await quotesService.createQuote(req.body, req.user!, req.requestId, req.ip);
      return sendSuccess(req, res, quote, 201);
    } catch (err) {
      return next(err);
    }
  }
);

quotesRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const { items, total } = await quotesService.listQuotes(req.user!, page, limit, status);
    return sendSuccess(req, res, items, 200, buildPaginationMeta(page, limit, total));
  } catch (err) {
    return next(err);
  }
});

quotesRouter.get('/:id', authenticate, async (req, res, next) => {
  try {
    const quote = await quotesService.getQuoteById(param(req, 'id'), req.user!);
    return sendSuccess(req, res, quote);
  } catch (err) {
    return next(err);
  }
});

quotesRouter.post(
  '/:id/submit',
  authenticate,
  authorizeRoles(RoleName.POLICYHOLDER, RoleName.AGENT, RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const result = await quotesService.submitQuoteForUnderwriting(param(req, 'id'), req.user!, req.requestId, req.ip);
      return sendSuccess(req, res, result);
    } catch (err) {
      return next(err);
    }
  }
);
