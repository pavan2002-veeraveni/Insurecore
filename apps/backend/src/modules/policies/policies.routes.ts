import { Router } from 'express';
import { z } from 'zod';
import { RoleName } from '@insurecore/shared-types';
import { endorsementRequestSchema, issuePolicySchema, renewalRequestSchema } from '@insurecore/validation';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { buildPaginationMeta, param, sendSuccess } from '../../utils/response';
import { policiesService } from './policies.service';

export const policiesRouter = Router();

policiesRouter.get(
  '/endorsements/pending',
  authenticate,
  authorizeRoles(RoleName.UNDERWRITER, RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const items = await policiesService.listPendingEndorsements();
      return sendSuccess(req, res, items);
    } catch (err) {
      return next(err);
    }
  }
);

policiesRouter.post(
  '/issue',
  authenticate,
  authorizeRoles(RoleName.POLICYHOLDER, RoleName.AGENT, RoleName.UNDERWRITER, RoleName.ADMIN),
  validateBody(issuePolicySchema),
  async (req, res, next) => {
    try {
      const policy = await policiesService.issuePolicy(req.body, req.user!, req.requestId, req.ip);
      return sendSuccess(req, res, policy, 201);
    } catch (err) {
      return next(err);
    }
  }
);

policiesRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const { items, total } = await policiesService.listPolicies(req.user!, page, limit, status);
    return sendSuccess(req, res, items, 200, buildPaginationMeta(page, limit, total));
  } catch (err) {
    return next(err);
  }
});

policiesRouter.get('/:id', authenticate, async (req, res, next) => {
  try {
    const policy = await policiesService.getPolicyById(param(req, 'id'), req.user!);
    return sendSuccess(req, res, policy);
  } catch (err) {
    return next(err);
  }
});

policiesRouter.post(
  '/:id/endorsements',
  authenticate,
  authorizeRoles(RoleName.POLICYHOLDER, RoleName.AGENT, RoleName.ADMIN),
  validateBody(endorsementRequestSchema),
  async (req, res, next) => {
    try {
      const endorsement = await policiesService.requestEndorsement(
        param(req, 'id'),
        req.body,
        req.user!,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, endorsement, 201);
    } catch (err) {
      return next(err);
    }
  }
);

const decideEndorsementSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().min(5).max(1000),
});

policiesRouter.patch(
  '/:id/endorsements/:endorsementId',
  authenticate,
  authorizeRoles(RoleName.UNDERWRITER, RoleName.ADMIN),
  validateBody(decideEndorsementSchema),
  async (req, res, next) => {
    try {
      const decided = await policiesService.decideEndorsement(
        param(req, 'id'),
        param(req, 'endorsementId'),
        req.body.decision,
        req.body.reason,
        req.user!,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, decided);
    } catch (err) {
      return next(err);
    }
  }
);

policiesRouter.post(
  '/:id/renewals',
  authenticate,
  authorizeRoles(RoleName.POLICYHOLDER, RoleName.AGENT, RoleName.ADMIN),
  validateBody(renewalRequestSchema),
  async (req, res, next) => {
    try {
      const renewed = await policiesService.renewPolicy(param(req, 'id'), req.body, req.user!, req.requestId, req.ip);
      return sendSuccess(req, res, renewed, 201);
    } catch (err) {
      return next(err);
    }
  }
);
