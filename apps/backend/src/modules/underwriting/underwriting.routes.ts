import { Router } from 'express';
import { RoleName } from '@insurecore/shared-types';
import { underwritingDecisionSchema } from '@insurecore/validation';
import { prisma } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { Errors } from '../../utils/errors';
import { buildPaginationMeta, param, sendSuccess } from '../../utils/response';
import { auditService } from '../audit/audit.service';
import { notificationsService } from '../notifications/notifications.service';

export const underwritingRouter = Router();

underwritingRouter.get(
  '/applications',
  authenticate,
  authorizeRoles(RoleName.UNDERWRITER, RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;

      const where = status ? { status } : {};

      const [items, total] = await Promise.all([
        prisma.underwritingApplication.findMany({
          where,
          include: {
            quote: {
              include: {
                product: { select: { id: true, code: true, name: true, category: true } },
                customer: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
                items: true,
              },
            },
            decisions: { orderBy: { createdAt: 'desc' } },
          },
          orderBy: { submittedAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.underwritingApplication.count({ where }),
      ]);

      return sendSuccess(req, res, items, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      return next(err);
    }
  }
);

underwritingRouter.get(
  '/applications/:id',
  authenticate,
  authorizeRoles(RoleName.UNDERWRITER, RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const app = await prisma.underwritingApplication.findUnique({
        where: { id: param(req, 'id') },
        include: {
          quote: {
            include: {
              product: { include: { exclusions: true } },
              customer: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } }, addresses: true } },
              items: true,
            },
          },
          reviews: { include: { reviewer: { select: { firstName: true, lastName: true } } } },
          decisions: { include: { decidedBy: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: 'desc' } },
        },
      });
      if (!app) throw Errors.notFound('Underwriting application not found');
      return sendSuccess(req, res, app);
    } catch (err) {
      return next(err);
    }
  }
);

underwritingRouter.post(
  '/applications/:id/decisions',
  authenticate,
  authorizeRoles(RoleName.UNDERWRITER, RoleName.ADMIN),
  validateBody(underwritingDecisionSchema),
  async (req, res, next) => {
    try {
      const application = await prisma.underwritingApplication.findUnique({
        where: { id: param(req, 'id') },
        include: { quote: { include: { customer: { include: { user: true } } } } },
      });
      if (!application) throw Errors.notFound('Underwriting application not found');
      if (['APPROVED', 'REJECTED'].includes(application.status)) {
        throw Errors.conflict(`Underwriting application already finalized as ${application.status}`);
      }

      const nextQuoteStatus =
        req.body.decision === 'APPROVED'
          ? 'UNDERWRITING_APPROVED'
          : req.body.decision === 'REJECTED'
          ? 'UNDERWRITING_REJECTED'
          : 'INFO_REQUESTED';

      const updated = await prisma.$transaction(async (tx) => {
        const dec = await tx.underwritingDecision.create({
          data: {
            applicationId: application.id,
            decidedById: req.user!.id,
            decision: req.body.decision,
            reason: req.body.reason,
            conditions: req.body.conditions ?? null,
            adjustedPremium: req.body.adjustedPremium ? req.body.adjustedPremium.toFixed(2) : null,
          },
        });

        const updatedApp = await tx.underwritingApplication.update({
          where: { id: application.id },
          data: { status: req.body.decision },
        });

        await tx.quote.update({
          where: { id: application.quoteId },
          data: {
            status: nextQuoteStatus,
            ...(req.body.adjustedPremium ? { totalPremium: req.body.adjustedPremium.toFixed(2) } : {}),
          },
        });

        await auditService.record(
          {
            actorId: req.user!.id,
            actorRole: req.user!.roles[0],
            action: `UNDERWRITING_${req.body.decision}`,
            entityType: 'UNDERWRITING_APPLICATION',
            entityId: application.id,
            previousState: { status: application.status },
            newState: { status: req.body.decision, adjustedPremium: req.body.adjustedPremium ?? null },
            reason: req.body.reason,
            requestId: req.requestId,
            ipAddress: req.ip,
          },
          tx
        );

        return { application: updatedApp, decision: dec };
      });

      await notificationsService.createAndDispatch({
        userId: application.quote.customer.userId,
        email: application.quote.customer.user.email,
        title: `Underwriting Decision: ${application.quote.quoteNumber}`,
        message: `Your application ${application.applicationNumber} has been marked ${req.body.decision}.`,
      });

      return sendSuccess(req, res, updated);
    } catch (err) {
      return next(err);
    }
  }
);
