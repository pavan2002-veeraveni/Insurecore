import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { RoleName } from '@insurecore/shared-types';
import { prisma } from '../../config/prisma';
import { Errors } from '../../utils/errors';
import { hasAnyRole } from '../../utils/response';
import { auditService } from '../audit/audit.service';
import { notificationsService } from '../notifications/notifications.service';
import { enqueueBackgroundJob } from '../../queues/jobQueues';

export const policiesService = {
  async issuePolicy(
    params: { quoteId: string; effectiveDate?: string; paymentMethodToken: string },
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const quote = await prisma.quote.findUnique({
      where: { id: params.quoteId },
      include: {
        customer: { include: { user: true } },
        product: { include: { productCoverages: { include: { coverage: true } } } },
        items: true,
        underwritingApp: true,
        issuedPolicy: true,
      },
    });
    if (!quote) throw Errors.notFound('Quote not found');
    if (quote.issuedPolicy || quote.status === 'ISSUED') {
      throw Errors.conflict('Policy has already been issued for this quote', 'POLICY_ALREADY_ISSUED');
    }

    const isStaff = hasAnyRole(actor.roles, [RoleName.ADMIN, RoleName.UNDERWRITER, RoleName.AGENT]);
    if (!isStaff && quote.customerId !== actor.customerId) {
      throw Errors.forbidden('You can only issue policies for your own quotes');
    }

    if (quote.status !== 'UNDERWRITING_APPROVED') {
      throw Errors.conflict(
        `Quote must be UNDERWRITING_APPROVED before policy issuance (current: ${quote.status})`,
        'UNDERWRITING_REQUIRED'
      );
    }

    const effective = params.effectiveDate ? new Date(params.effectiveDate) : new Date();
    const expiration = new Date(effective.getTime() + quote.termMonths * 30 * 24 * 60 * 60 * 1000);
    const policyNumber = `POL-${new Date().getUTCFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

    const covLookup = new Map(quote.product.productCoverages.map((pc) => [pc.coverage.code, pc.coverageId]));

    const policy = await prisma.$transaction(async (tx) => {
      const created = await tx.policy.create({
        data: {
          policyNumber,
          quoteId: quote.id,
          customerId: quote.customerId,
          productId: quote.productId,
          agentId: quote.agentId,
          status: 'ACTIVE',
          effectiveDate: effective,
          expirationDate: expiration,
          deductible: quote.deductible,
          annualPremium: quote.totalPremium,
          ruleVersion: quote.ruleVersion,
          insuredParties: {
            create: {
              fullName: `${quote.customer.user.firstName} ${quote.customer.user.lastName}`,
              relationship: 'PRIMARY_INSURED',
              isPrimary: true,
            },
          },
          coverages: {
            create: quote.items
              .filter((item) => covLookup.has(item.coverageCode))
              .map((item) => ({
                coverageId: covLookup.get(item.coverageCode)!,
                coverageCode: item.coverageCode,
                limitAmount: item.limitAmount,
                deductible: quote.deductible,
              })),
          },
          documents: {
            create: {
              documentType: 'POLICY_SCHEDULE',
              title: `${quote.product.name} Schedule (${policyNumber})`,
              storageKey: `policy-docs/${policyNumber}-schedule.pdf`,
              mimeType: 'application/pdf',
              checksum: crypto.createHash('sha256').update(policyNumber).digest('hex'),
            },
          },
          statusHistory: {
            create: {
              previousStatus: null,
              newStatus: 'ACTIVE',
              reason: `Issued from quote ${quote.quoteNumber} via sandbox payment token`,
              changedById: actor.id,
            },
          },
        },
        include: {
          coverages: true,
          insuredParties: true,
          documents: true,
          product: true,
        },
      });

      await tx.quote.update({
        where: { id: quote.id },
        data: { status: 'ISSUED' },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'POLICY_ISSUED',
          entityType: 'POLICY',
          entityId: created.id,
          newState: {
            policyNumber: created.policyNumber,
            annualPremium: created.annualPremium,
            effectiveDate: created.effectiveDate,
            expirationDate: created.expirationDate,
          },
          requestId,
          ipAddress,
        },
        tx
      );

      return created;
    });

    await notificationsService.createAndDispatch({
      userId: quote.customer.userId,
      email: quote.customer.user.email,
      title: `Policy Issued: ${policy.policyNumber}`,
      message: `Your ${quote.product.name} policy ${policy.policyNumber} is now ACTIVE.`,
    });

    await enqueueBackgroundJob('RENEWAL_REMINDER', {
      userId: quote.customer.userId,
      policyNumber: policy.policyNumber,
      expirationDate: policy.expirationDate.toISOString(),
    });

    return policy;
  },

  async listPolicies(actor: NonNullable<Express.Request['user']>, page: number, limit: number, status?: string) {
    const where: Prisma.PolicyWhereInput = {
      ...(status ? { status } : {}),
    };

    if (actor.roles.includes(RoleName.POLICYHOLDER) && !actor.roles.includes(RoleName.ADMIN)) {
      where.customerId = actor.customerId || 'none';
    } else if (actor.roles.includes(RoleName.AGENT) && !actor.roles.includes(RoleName.ADMIN)) {
      where.OR = [
        ...(actor.agentId ? [{ agentId: actor.agentId }] : []),
        ...(actor.agentId
          ? [{ customer: { agentAssignments: { some: { agentId: actor.agentId, isActive: true } } } }]
          : []),
      ];
    }

    const [items, total] = await Promise.all([
      prisma.policy.findMany({
        where,
        include: {
          product: { select: { id: true, code: true, name: true, category: true } },
          customer: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
          coverages: true,
          endorsements: true,
          renewals: true,
        },
        orderBy: { issuedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.policy.count({ where }),
    ]);

    return { items, total };
  },

  async getPolicyById(policyId: string, actor: NonNullable<Express.Request['user']>) {
    const policy = await prisma.policy.findUnique({
      where: { id: policyId },
      include: {
        product: { include: { exclusions: true, productCoverages: { include: { coverage: true } } } },
        customer: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } }, addresses: true } },
        insuredParties: true,
        coverages: { include: { coverage: true } },
        documents: true,
        endorsements: { orderBy: { createdAt: 'desc' } },
        renewals: { orderBy: { createdAt: 'desc' } },
        statusHistory: { orderBy: { createdAt: 'desc' } },
        claims: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!policy) throw Errors.notFound('Policy not found');

    const isStaff = hasAnyRole(actor.roles, [
      RoleName.ADMIN,
      RoleName.UNDERWRITER,
      RoleName.CLAIMS_OFFICER,
      RoleName.FINANCE_OFFICER,
    ]);
    if (!isStaff) {
      const ownsPolicy = actor.customerId && policy.customerId === actor.customerId;
      const agentAllowed =
        actor.agentId &&
        (policy.agentId === actor.agentId ||
          Boolean(
            await prisma.agentCustomerAssignment.findUnique({
              where: { agentId_customerId: { agentId: actor.agentId, customerId: policy.customerId } },
            })
          ));
      if (!ownsPolicy && !agentAllowed) {
        throw Errors.forbidden('You are not authorized to access this policy');
      }
    }

    return policy;
  },

  async requestEndorsement(
    policyId: string,
    input: { endorsementType: string; description: string; requestedChanges: Record<string, unknown> },
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const policy = await this.getPolicyById(policyId, actor);
    if (policy.status !== 'ACTIVE') {
      throw Errors.conflict(`Endorsements can only be requested on ACTIVE policies (current: ${policy.status})`);
    }

    const endorsementNumber = `END-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const premiumDelta = input.endorsementType === 'ADD_COVERAGE' ? '45.00' : '0.00';

    const endorsement = await prisma.$transaction(async (tx) => {
      const created = await tx.endorsement.create({
        data: {
          endorsementNumber,
          policyId: policy.id,
          endorsementType: input.endorsementType,
          description: input.description,
          requestedChanges: input.requestedChanges as Prisma.InputJsonValue,
          premiumDelta,
          status: 'PENDING',
        },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'ENDORSEMENT_REQUESTED',
          entityType: 'ENDORSEMENT',
          entityId: created.id,
          newState: { endorsementNumber, endorsementType: input.endorsementType, policyId: policy.id },
          requestId,
          ipAddress,
        },
        tx
      );

      return created;
    });

    return endorsement;
  },

  async listPendingEndorsements() {
    return prisma.endorsement.findMany({
      where: { status: 'PENDING' },
      include: {
        policy: {
          select: {
            id: true,
            policyNumber: true,
            deductible: true,
            product: { select: { name: true } },
            customer: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  async decideEndorsement(
    policyId: string,
    endorsementId: string,
    decision: 'APPROVED' | 'REJECTED',
    reason: string,
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const endorsement = await prisma.endorsement.findFirst({
      where: { id: endorsementId, policyId },
      include: { policy: true },
    });
    if (!endorsement) throw Errors.notFound('Endorsement not found');
    if (endorsement.status !== 'PENDING') {
      throw Errors.conflict(`Endorsement already finalized as ${endorsement.status}`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const decided = await tx.endorsement.update({
        where: { id: endorsement.id },
        data: {
          status: decision,
          decisionReason: reason,
          effectiveDate: decision === 'APPROVED' ? new Date() : null,
        },
      });

      if (decision === 'APPROVED') {
        const changes = endorsement.requestedChanges as { deductible?: number };
        if (typeof changes.deductible === 'number' && changes.deductible >= 0) {
          await tx.policy.update({
            where: { id: policyId },
            data: { deductible: changes.deductible.toFixed(2) },
          });
        }
      }

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: `ENDORSEMENT_${decision}`,
          entityType: 'ENDORSEMENT',
          entityId: endorsement.id,
          previousState: { status: endorsement.status },
          newState: { status: decision },
          reason,
          requestId,
          ipAddress,
        },
        tx
      );
      return decided;
    });

    return updated;
  },

  async renewPolicy(
    policyId: string,
    input: { termMonths: number; notes?: string },
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const policy = await this.getPolicyById(policyId, actor);
    if (!['ACTIVE', 'PENDING_RENEWAL', 'EXPIRED'].includes(policy.status)) {
      throw Errors.conflict(`Policy in status ${policy.status} cannot be renewed`);
    }

    const baseDate = policy.expirationDate > new Date() ? policy.expirationDate : new Date();
    const newExpiration = new Date(baseDate.getTime() + input.termMonths * 30 * 24 * 60 * 60 * 1000);
    const renewalNumber = `RNW-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const result = await prisma.$transaction(async (tx) => {
      const renewal = await tx.renewal.create({
        data: {
          renewalNumber,
          policyId: policy.id,
          previousExpiration: policy.expirationDate,
          newExpiration,
          renewalPremium: policy.annualPremium,
          status: 'COMPLETED',
          notes: input.notes ?? null,
        },
      });

      const updatedPolicy = await tx.policy.update({
        where: { id: policy.id },
        data: {
          status: 'ACTIVE',
          expirationDate: newExpiration,
        },
      });

      await tx.policyStatusHistory.create({
        data: {
          policyId: policy.id,
          previousStatus: policy.status,
          newStatus: 'ACTIVE',
          reason: `Policy renewed (${renewalNumber}) for ${input.termMonths} months`,
          changedById: actor.id,
        },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'POLICY_RENEWED',
          entityType: 'POLICY',
          entityId: policy.id,
          previousState: { status: policy.status, expirationDate: policy.expirationDate },
          newState: { status: 'ACTIVE', expirationDate: newExpiration, renewalNumber },
          requestId,
          ipAddress,
        },
        tx
      );

      return { renewal, policy: updatedPolicy };
    });

    return result;
  },
};
