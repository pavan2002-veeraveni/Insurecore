import { Prisma } from '@prisma/client';
import { ClaimStatus, RoleName, SettlementStatus } from '@insurecore/shared-types';
import { prisma } from '../../config/prisma';
import { Errors } from '../../utils/errors';
import { hasAnyRole } from '../../utils/response';
import { auditService } from '../audit/audit.service';
import { paymentGatewaySandbox } from '../integrations/sandbox.adapters';
import { notificationsService } from '../notifications/notifications.service';

export const settlementsService = {
  async initiateSettlement(
    input: { claimId: string; settlementAmount: number; payeeName: string; payeeAccountRef: string; notes?: string },
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const result = await prisma.$transaction(async (tx) => {
      // Exclusive row lock on claim to prevent concurrent settlement initiation
      const lockedClaim = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status FROM claims WHERE id = ${input.claimId} FOR UPDATE
      `;
      if (!lockedClaim || lockedClaim.length === 0) {
        throw Errors.notFound('Claim not found');
      }

      const claimStatus = lockedClaim[0].status;
      if (![ClaimStatus.APPROVED, ClaimStatus.APPEAL_APPROVED].includes(claimStatus as 'APPROVED' | 'APPEAL_APPROVED')) {
        throw Errors.conflict(
          `Claim must be APPROVED or APPEAL_APPROVED before settlement initiation (current: ${claimStatus})`,
          'CLAIM_NOT_ELIGIBLE_FOR_SETTLEMENT'
        );
      }

      const existing = await tx.settlement.findUnique({ where: { claimId: input.claimId } });
      if (existing) {
        throw Errors.conflict(
          `Settlement ${existing.settlementNumber} already exists for this claim`,
          'DUPLICATE_SETTLEMENT_PREVENTED'
        );
      }

      const settlementNumber = `STL-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
      const settlement = await tx.settlement.create({
        data: {
          settlementNumber,
          claimId: input.claimId,
          settlementAmount: input.settlementAmount.toFixed(2),
          payeeName: input.payeeName,
          payeeAccountRef: input.payeeAccountRef,
          status: SettlementStatus.PENDING,
          initiatedById: actor.id,
          notes: input.notes ?? null,
        },
      });

      await tx.claim.update({
        where: { id: input.claimId },
        data: { status: ClaimStatus.SETTLEMENT_PENDING },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: input.claimId,
          previousStatus: claimStatus,
          newStatus: ClaimStatus.SETTLEMENT_PENDING,
          actorId: actor.id,
          reason: `Settlement ${settlementNumber} initiated for $${input.settlementAmount.toFixed(2)}`,
        },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'SETTLEMENT_INITIATED',
          entityType: 'SETTLEMENT',
          entityId: settlement.id,
          newState: { settlementNumber, claimId: input.claimId, amount: settlement.settlementAmount },
          requestId,
          ipAddress,
        },
        tx
      );

      return settlement;
    });

    return result;
  },

  async processSettlement(
    settlementId: string,
    input: { paymentMethod: string; simulateFailure?: boolean },
    actor: NonNullable<Express.Request['user']>,
    idempotencyKey?: string,
    requestId?: string,
    ipAddress?: string
  ) {
    const effectiveIdemKey = idempotencyKey || `auto-stl-${settlementId}`;

    const cached = await prisma.idempotencyKey.findUnique({
      where: { scope_key: { scope: `SETTLEMENT_PAY:${settlementId}`, key: effectiveIdemKey } },
    });
    if (cached) {
      return { ...(cached.responseBody as object), idempotentReplay: true };
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: string; claim_id: string }>>`
        SELECT id, status, claim_id FROM settlements WHERE id = ${settlementId} FOR UPDATE
      `;
      if (!locked || locked.length === 0) {
        throw Errors.notFound('Settlement not found');
      }

      const currentStatus = locked[0].status;
      if (currentStatus === SettlementStatus.COMPLETED) {
        throw Errors.conflict('Settlement has already been paid and completed', 'DUPLICATE_SETTLEMENT_PAYOUT');
      }
      if (currentStatus === SettlementStatus.PROCESSING) {
        throw Errors.conflict('Settlement payout is already in progress', 'SETTLEMENT_IN_PROGRESS');
      }

      const settlement = await tx.settlement.findUnique({
        where: { id: settlementId },
        include: { claim: { include: { customer: { include: { user: true } } } } },
      });
      if (!settlement) throw Errors.notFound('Settlement not found');

      await tx.settlement.update({
        where: { id: settlement.id },
        data: { status: SettlementStatus.PROCESSING },
      });
      await tx.claim.update({
        where: { id: settlement.claimId },
        data: { status: ClaimStatus.SETTLEMENT_PROCESSING },
      });

      return settlement;
    });

    // Execute sandbox payment gateway outside DB lock
    const paymentNumber = `PAY-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const gatewayRes = await paymentGatewaySandbox.initiatePayout({
      paymentNumber,
      amount: txResult.settlementAmount.toString(),
      payeeAccountRef: txResult.payeeAccountRef,
      simulateFailure: input.simulateFailure,
    });

    const finalResult = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          paymentNumber,
          settlementId: txResult.id,
          amount: txResult.settlementAmount,
          currency: 'USD',
          paymentMethod: input.paymentMethod,
          providerRef: gatewayRes.providerRef,
          idempotencyKey: effectiveIdemKey,
          status: gatewayRes.status,
          failureReason: gatewayRes.failureReason,
          transactions: {
            create: {
              transactionType: 'DISBURSEMENT',
              amount: txResult.settlementAmount,
              status: gatewayRes.status,
              providerPayload: gatewayRes as unknown as Prisma.InputJsonValue,
            },
          },
        },
      });

      const nextSettlementStatus =
        gatewayRes.status === 'SUCCEEDED' ? SettlementStatus.COMPLETED : SettlementStatus.FAILED;
      const nextClaimStatus =
        gatewayRes.status === 'SUCCEEDED' ? ClaimStatus.SETTLED : ClaimStatus.SETTLEMENT_PENDING;

      const updatedSettlement = await tx.settlement.update({
        where: { id: txResult.id },
        data: {
          status: nextSettlementStatus,
          ...(gatewayRes.status === 'SUCCEEDED' ? { settledAt: new Date() } : {}),
        },
      });

      await tx.claim.update({
        where: { id: txResult.claimId },
        data: {
          status: nextClaimStatus,
          ...(gatewayRes.status === 'SUCCEEDED' ? { closedAt: new Date() } : {}),
        },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: txResult.claimId,
          previousStatus: ClaimStatus.SETTLEMENT_PROCESSING,
          newStatus: nextClaimStatus,
          actorId: actor.id,
          reason:
            gatewayRes.status === 'SUCCEEDED'
              ? `Sandbox payment ${paymentNumber} succeeded (${gatewayRes.providerRef})`
              : `Sandbox payment ${paymentNumber} failed: ${gatewayRes.failureReason}`,
        },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: gatewayRes.status === 'SUCCEEDED' ? 'SETTLEMENT_PAID' : 'SETTLEMENT_PAYMENT_FAILED',
          entityType: 'SETTLEMENT',
          entityId: txResult.id,
          previousState: { status: SettlementStatus.PENDING },
          newState: { status: nextSettlementStatus, paymentNumber, providerRef: gatewayRes.providerRef },
          requestId,
          ipAddress,
        },
        tx
      );

      const responseBody = { settlement: updatedSettlement, payment };
      await tx.idempotencyKey.create({
        data: {
          scope: `SETTLEMENT_PAY:${settlementId}`,
          key: effectiveIdemKey,
          responseCode: 200,
          responseBody: responseBody as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      return responseBody;
    });

    await notificationsService.createAndDispatch({
      userId: txResult.claim.customer.userId,
      email: txResult.claim.customer.user.email,
      title: `Settlement ${txResult.settlementNumber}: ${finalResult.settlement.status}`,
      message:
        finalResult.settlement.status === SettlementStatus.COMPLETED
          ? `Your settlement of $${txResult.settlementAmount} has been disbursed (Ref: ${gatewayRes.providerRef}).`
          : `Settlement payment failed in sandbox and remains recoverable for retry.`,
    });

    return finalResult;
  },

  async listSettlements(actor: NonNullable<Express.Request['user']>, page: number, limit: number, status?: string) {
    const where: Prisma.SettlementWhereInput = {
      ...(status ? { status } : {}),
      ...(actor.roles.includes(RoleName.POLICYHOLDER) && !actor.roles.includes(RoleName.ADMIN)
        ? { claim: { customerId: actor.customerId || 'none' } }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.settlement.findMany({
        where,
        include: {
          claim: { select: { id: true, claimNumber: true, status: true, customerId: true } },
          payments: { orderBy: { createdAt: 'desc' } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.settlement.count({ where }),
    ]);

    return { items, total };
  },

  async getSettlementById(settlementId: string, actor: NonNullable<Express.Request['user']>) {
    const settlement = await prisma.settlement.findUnique({
      where: { id: settlementId },
      include: {
        claim: { include: { policy: true, customer: { include: { user: { select: { email: true, firstName: true, lastName: true } } } } } },
        payments: { include: { transactions: true, reconciliation: true } },
      },
    });
    if (!settlement) throw Errors.notFound('Settlement not found');

    const isStaff = hasAnyRole(actor.roles, [
      RoleName.ADMIN,
      RoleName.CLAIMS_OFFICER,
      RoleName.FINANCE_OFFICER,
    ]);
    if (!isStaff && settlement.claim.customerId !== actor.customerId) {
      throw Errors.forbidden('You cannot access another customer settlement');
    }
    return settlement;
  },
};
