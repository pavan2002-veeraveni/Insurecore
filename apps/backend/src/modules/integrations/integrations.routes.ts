import { Router } from 'express';
import { ClaimStatus, RoleName, SettlementStatus } from '@insurecore/shared-types';
import { prisma } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { Errors } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { auditService } from '../audit/audit.service';
import { paymentGatewaySandbox } from './sandbox.adapters';

export const integrationsRouter = Router();

integrationsRouter.get(
  '/events',
  authenticate,
  authorizeRoles(RoleName.ADMIN, RoleName.FINANCE_OFFICER),
  async (_req, res, next) => {
    try {
      const events = await prisma.integrationEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      return sendSuccess(_req, res, events);
    } catch (err) {
      return next(err);
    }
  }
);

integrationsRouter.post('/webhooks/payment', async (req, res, next) => {
  try {
    const signature = req.header('X-InsureCore-Signature');
    const rawBody = JSON.stringify(req.body);

    if (!paymentGatewaySandbox.verifyWebhookSignature(rawBody, signature)) {
      return next(Errors.unauthorized('Invalid webhook HMAC signature'));
    }

    const { eventId, eventType, providerRef, status, failureReason } = req.body as {
      eventId?: string;
      eventType?: string;
      providerRef?: string;
      status?: 'SUCCEEDED' | 'FAILED';
      failureReason?: string;
    };

    if (!eventId || !eventType || !providerRef || !status) {
      return next(Errors.badRequest('Missing required webhook fields: eventId, eventType, providerRef, status'));
    }

    // Idempotent duplicate webhook detection
    const existingWebhook = await prisma.paymentWebhook.findUnique({ where: { providerEventId: eventId } });
    if (existingWebhook) {
      return sendSuccess(req, res, { duplicate: true, eventId, status: existingWebhook.status });
    }

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { providerRef },
        include: { settlement: true },
      });

      const webhookRecord = await tx.paymentWebhook.create({
        data: {
          paymentId: payment?.id ?? null,
          providerEventId: eventId,
          eventType,
          signatureValid: true,
          payload: req.body,
          status: 'PROCESSED',
          processedAt: new Date(),
        },
      });

      if (payment) {
        const nextPayStatus = status === 'SUCCEEDED' ? 'SUCCEEDED' : 'FAILED';
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: nextPayStatus, failureReason: failureReason ?? null },
        });

        await tx.paymentTransaction.create({
          data: {
            paymentId: payment.id,
            transactionType: 'WEBHOOK_UPDATE',
            amount: payment.amount,
            status: nextPayStatus,
            providerPayload: req.body,
          },
        });

        await tx.settlement.update({
          where: { id: payment.settlementId },
          data: {
            status: status === 'SUCCEEDED' ? SettlementStatus.COMPLETED : SettlementStatus.FAILED,
            ...(status === 'SUCCEEDED' ? { settledAt: new Date() } : {}),
          },
        });

        await tx.claim.update({
          where: { id: payment.settlement.claimId },
          data: {
            status: status === 'SUCCEEDED' ? ClaimStatus.SETTLED : ClaimStatus.SETTLEMENT_PENDING,
            ...(status === 'SUCCEEDED' ? { closedAt: new Date() } : {}),
          },
        });

        await auditService.record(
          {
            actorId: null,
            actorRole: 'PAYMENT_WEBHOOK',
            action: `WEBHOOK_PAYMENT_${status}`,
            entityType: 'PAYMENT',
            entityId: payment.id,
            newState: { eventId, status, providerRef },
            requestId: req.requestId,
            ipAddress: req.ip,
          },
          tx
        );
      }

      return webhookRecord;
    });

    return sendSuccess(req, res, { processed: true, webhookId: result.id });
  } catch (err) {
    return next(err);
  }
});
