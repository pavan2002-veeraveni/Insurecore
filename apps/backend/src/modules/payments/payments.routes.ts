import { Router } from 'express';
import { z } from 'zod';
import { RoleName } from '@insurecore/shared-types';
import { prisma } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { Errors } from '../../utils/errors';
import { buildPaginationMeta, sendSuccess } from '../../utils/response';
import { auditService } from '../audit/audit.service';

export const paymentsRouter = Router();

paymentsRouter.get(
  '/',
  authenticate,
  authorizeRoles(RoleName.FINANCE_OFFICER, RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const where = status ? { status } : {};

      const [items, total] = await Promise.all([
        prisma.payment.findMany({
          where,
          include: {
            settlement: { include: { claim: { select: { claimNumber: true } } } },
            transactions: true,
            reconciliation: true,
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.payment.count({ where }),
      ]);

      return sendSuccess(req, res, items, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      return next(err);
    }
  }
);

const reconcileSchema = z.object({
  paymentId: z.string().uuid(),
  settledAmount: z.number().nonnegative(),
});

paymentsRouter.post(
  '/reconcile',
  authenticate,
  authorizeRoles(RoleName.FINANCE_OFFICER, RoleName.ADMIN),
  validateBody(reconcileSchema),
  async (req, res, next) => {
    try {
      const payment = await prisma.payment.findUnique({ where: { id: req.body.paymentId } });
      if (!payment) throw Errors.notFound('Payment not found');

      const expected = Number(payment.amount);
      const settled = req.body.settledAmount;
      const discrepancy = Math.abs(expected - settled);
      const status = discrepancy < 0.01 ? 'MATCHED' : 'DISCREPANCY';

      const rec = await prisma.$transaction(async (tx) => {
        const record = await tx.paymentReconciliation.create({
          data: {
            paymentId: payment.id,
            expectedAmount: expected.toFixed(2),
            settledAmount: settled.toFixed(2),
            discrepancy: discrepancy.toFixed(2),
            status,
            reconciledById: req.user!.id,
          },
        });

        await auditService.record(
          {
            actorId: req.user!.id,
            actorRole: req.user!.roles[0],
            action: 'PAYMENT_RECONCILED',
            entityType: 'PAYMENT',
            entityId: payment.id,
            newState: { status, discrepancy: discrepancy.toFixed(2) },
            requestId: req.requestId,
            ipAddress: req.ip,
          },
          tx
        );

        return record;
      });

      return sendSuccess(req, res, rec, 201);
    } catch (err) {
      return next(err);
    }
  }
);
