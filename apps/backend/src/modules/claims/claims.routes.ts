import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ClaimStatus, RoleName } from '@insurecore/shared-types';
import {
  appealDecisionSchema,
  claimAppealSchema,
  claimAssessmentSchema,
  claimDecisionSchema,
  createClaimSchema,
} from '@insurecore/validation';
import { env } from '../../config/env';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { Errors } from '../../utils/errors';
import { buildPaginationMeta, param, sendSuccess } from '../../utils/response';
import { claimsService } from './claims.service';

export const claimsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadSizeBytes },
});

claimsRouter.post(
  '/',
  authenticate,
  authorizeRoles(RoleName.POLICYHOLDER, RoleName.AGENT, RoleName.ADMIN),
  validateBody(createClaimSchema),
  async (req, res, next) => {
    try {
      const idempotencyKey = req.header('Idempotency-Key');
      const result = await claimsService.createClaim(
        req.body,
        req.user!,
        idempotencyKey,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, result.claim, result.replayed ? 200 : 201);
    } catch (err) {
      return next(err);
    }
  }
);

claimsRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const { items, total } = await claimsService.listClaims(req.user!, page, limit, { status, search });
    return sendSuccess(req, res, items, 200, buildPaginationMeta(page, limit, total));
  } catch (err) {
    return next(err);
  }
});

claimsRouter.get('/:id', authenticate, async (req, res, next) => {
  try {
    const claim = await claimsService.ensureClaimAccess(param(req, 'id'), req.user!);
    return sendSuccess(req, res, claim);
  } catch (err) {
    return next(err);
  }
});

claimsRouter.post(
  '/:id/evidence',
  authenticate,
  authorizeRoles(RoleName.POLICYHOLDER, RoleName.CLAIMS_OFFICER, RoleName.ADMIN),
  upload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return next(Errors.badRequest('Evidence file is required (multipart field name: file)'));
      }
      const evidence = await claimsService.uploadEvidence(
        param(req, 'id'),
        req.file,
        req.user!,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, evidence, 201);
    } catch (err) {
      return next(err);
    }
  }
);

claimsRouter.get('/:id/evidence/:evidenceId/download-url', authenticate, async (req, res, next) => {
  try {
    const signed = await claimsService.getSignedEvidenceUrl(
      param(req, 'id'),
      param(req, 'evidenceId'),
      req.user!,
      req.requestId,
      req.ip
    );
    return sendSuccess(req, res, signed);
  } catch (err) {
    return next(err);
  }
});

const assignSchema = z.object({ officerId: z.string().uuid() });

claimsRouter.post(
  '/:id/assign',
  authenticate,
  authorizeRoles(RoleName.CLAIMS_OFFICER, RoleName.ADMIN),
  validateBody(assignSchema),
  async (req, res, next) => {
    try {
      const assignment = await claimsService.assignOfficer(
        param(req, 'id'),
        req.body.officerId,
        req.user!,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, assignment);
    } catch (err) {
      return next(err);
    }
  }
);

claimsRouter.post(
  '/:id/assess',
  authenticate,
  authorizeRoles(RoleName.CLAIMS_OFFICER, RoleName.ADMIN),
  validateBody(claimAssessmentSchema),
  async (req, res, next) => {
    try {
      const assessment = await claimsService.recordAssessment(
        param(req, 'id'),
        req.body,
        req.user!,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, assessment, 201);
    } catch (err) {
      return next(err);
    }
  }
);

claimsRouter.post(
  '/:id/decisions',
  authenticate,
  authorizeRoles(RoleName.CLAIMS_OFFICER, RoleName.ADMIN),
  validateBody(claimDecisionSchema),
  async (req, res, next) => {
    try {
      const idempotencyKey = req.header('Idempotency-Key');
      const result = await claimsService.decideClaim(
        param(req, 'id'),
        {
          targetStatus: req.body.targetStatus as ClaimStatus,
          reason: req.body.reason,
          approvedAmount: req.body.approvedAmount,
        },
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

claimsRouter.post(
  '/:id/appeals',
  authenticate,
  authorizeRoles(RoleName.POLICYHOLDER, RoleName.ADMIN),
  validateBody(claimAppealSchema),
  async (req, res, next) => {
    try {
      const appeal = await claimsService.submitAppeal(
        param(req, 'id'),
        req.body,
        req.user!,
        req.requestId,
        req.ip
      );
      return sendSuccess(req, res, appeal, 201);
    } catch (err) {
      return next(err);
    }
  }
);

claimsRouter.post(
  '/:id/appeals/:appealId/decisions',
  authenticate,
  authorizeRoles(RoleName.CLAIMS_OFFICER, RoleName.ADMIN),
  validateBody(appealDecisionSchema),
  async (req, res, next) => {
    try {
      const decided = await claimsService.decideAppeal(
        param(req, 'id'),
        param(req, 'appealId'),
        req.body,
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
