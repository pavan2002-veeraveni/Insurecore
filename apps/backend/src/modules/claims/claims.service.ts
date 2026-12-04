import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import {
  ALLOWED_CLAIM_TRANSITIONS,
  ClaimStatus,
  RoleName,
} from '@insurecore/shared-types';
import { CreateClaimInput } from '@insurecore/validation';
import { prisma } from '../../config/prisma';
import { Errors } from '../../utils/errors';
import { hasAnyRole } from '../../utils/response';
import { auditService } from '../audit/audit.service';
import { analyticsClient } from '../integrations/analytics.client';
import { storageAdapter } from '../integrations/sandbox.adapters';
import { notificationsService } from '../notifications/notifications.service';

export const claimsService = {
  async ensureClaimAccess(claimId: string, actor: NonNullable<Express.Request['user']>) {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        policy: {
          include: {
            product: { include: { exclusions: true } },
            coverages: { include: { coverage: true } },
          },
        },
        customer: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } } },
        items: true,
        evidence: { orderBy: { createdAt: 'desc' } },
        assignments: {
          where: { isActive: true },
          include: { officer: { select: { id: true, firstName: true, lastName: true, email: true } } },
        },
        assessments: {
          include: { assessor: { select: { id: true, firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
        },
        decisions: {
          include: { decidedBy: { select: { id: true, firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
        },
        appeals: { orderBy: { createdAt: 'desc' } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
        settlement: { include: { payments: true } },
      },
    });
    if (!claim) throw Errors.notFound('Claim not found');

    const isStaff = hasAnyRole(actor.roles, [
      RoleName.ADMIN,
      RoleName.CLAIMS_OFFICER,
      RoleName.FINANCE_OFFICER,
      RoleName.UNDERWRITER,
    ]);
    if (!isStaff && claim.customerId !== actor.customerId) {
      throw Errors.forbidden('You are not authorized to access this claim or its documents');
    }

    return claim;
  },

  async createClaim(
    input: CreateClaimInput,
    actor: NonNullable<Express.Request['user']>,
    idempotencyKey?: string,
    requestId?: string,
    ipAddress?: string
  ) {
    if (idempotencyKey) {
      const cached = await prisma.idempotencyKey.findUnique({
        where: { scope_key: { scope: `CREATE_CLAIM:${actor.id}`, key: idempotencyKey } },
      });
      if (cached) {
        return { claim: cached.responseBody, replayed: true };
      }
    }

    const policy = await prisma.policy.findUnique({
      where: { id: input.policyId },
      include: {
        coverages: { include: { coverage: true } },
        product: { include: { exclusions: true } },
        customer: { include: { user: true } },
      },
    });
    if (!policy) throw Errors.notFound('Policy not found');

    const isStaff = hasAnyRole(actor.roles, [RoleName.ADMIN, RoleName.AGENT, RoleName.CLAIMS_OFFICER]);
    if (!isStaff && policy.customerId !== actor.customerId) {
      throw Errors.forbidden('You can only submit claims on your own policies');
    }

    const incidentDate = new Date(input.incidentDate);
    if (policy.status !== 'ACTIVE') {
      throw Errors.unprocessable(
        `Policy ${policy.policyNumber} is ${policy.status} and does not qualify for claims.`,
        'POLICY_NOT_ACTIVE'
      );
    }
    if (incidentDate < policy.effectiveDate || incidentDate > policy.expirationDate) {
      throw Errors.unprocessable(
        `Incident date ${incidentDate.toISOString()} falls outside policy coverage period (${policy.effectiveDate.toISOString()} - ${policy.expirationDate.toISOString()}).`,
        'POLICY_EXPIRED_OR_OUT_OF_PERIOD'
      );
    }

    const matchingCoverage =
      policy.coverages.find((c) => c.coverageCode === input.claimType) || policy.coverages[0];
    if (!matchingCoverage) {
      throw Errors.unprocessable('No active coverage found on this policy for the claim type.', 'COVERAGE_NOT_INCLUDED');
    }

    // Prevent duplicate claim submission for same policy + type + incident day
    const dayKey = incidentDate.toISOString().slice(0, 10);
    const submissionHash = crypto
      .createHash('sha256')
      .update(`${policy.id}:${input.claimType}:${dayKey}`)
      .digest('hex');

    const duplicate = await prisma.claim.findUnique({ where: { submissionHash } });
    if (duplicate) {
      throw Errors.conflict(
        `A claim (${duplicate.claimNumber}) already exists for this policy, claim type, and incident date.`,
        'DUPLICATE_CLAIM'
      );
    }

    // Compute advisory payout calculation via FastAPI
    const calc = await analyticsClient.calculateClaim({
      claim_type: input.claimType,
      claimed_amount: input.claimedAmount.toFixed(2),
      coverage_limit: matchingCoverage.limitAmount.toString(),
      deductible: policy.deductible.toString(),
      policy_status: policy.status,
      effective_date: policy.effectiveDate.toISOString(),
      expiration_date: policy.expirationDate.toISOString(),
      incident_date: incidentDate.toISOString(),
      coverage_present: true,
      excluded: false,
      rule_version: policy.ruleVersion,
    });

    const claimNumber = `CLM-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const initialStatus = input.submitImmediately ? ClaimStatus.SUBMITTED : ClaimStatus.DRAFT;

    const claim = await prisma.$transaction(async (tx) => {
      const created = await tx.claim.create({
        data: {
          claimNumber,
          policyId: policy.id,
          customerId: policy.customerId,
          claimType: input.claimType,
          status: initialStatus,
          incidentDate,
          incidentLocation: input.incidentLocation,
          description: input.description,
          claimedAmount: input.claimedAmount.toFixed(2),
          eligibleAmount: calc.eligible_amount,
          deductibleApplied: calc.deductible_applied,
          submissionHash,
          submittedAt: input.submitImmediately ? new Date() : null,
          ...(input.items && input.items.length > 0
            ? {
                items: {
                  create: input.items.map((item) => ({
                    title: item.title,
                    category: item.category,
                    claimedAmount: item.claimedAmount.toFixed(2),
                    description: item.description ?? null,
                  })),
                },
              }
            : {}),
          statusHistory: {
            create: {
              previousStatus: null,
              newStatus: initialStatus,
              actorId: actor.id,
              reason: input.submitImmediately ? 'Claim submitted by policyholder' : 'Claim saved as draft',
            },
          },
        },
        include: { items: true, policy: true },
      });

      if (idempotencyKey) {
        await tx.idempotencyKey.create({
          data: {
            scope: `CREATE_CLAIM:${actor.id}`,
            key: idempotencyKey,
            responseCode: 201,
            responseBody: created as unknown as Prisma.InputJsonValue,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      }

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'CLAIM_CREATED',
          entityType: 'CLAIM',
          entityId: created.id,
          newState: {
            claimNumber: created.claimNumber,
            status: created.status,
            claimedAmount: created.claimedAmount,
            eligibleAmount: created.eligibleAmount,
          },
          requestId,
          ipAddress,
        },
        tx
      );

      return created;
    });

    return { claim, replayed: false };
  },

  async listClaims(
    actor: NonNullable<Express.Request['user']>,
    page: number,
    limit: number,
    filters: { status?: string; search?: string }
  ) {
    const where: Prisma.ClaimWhereInput = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.search
        ? {
            OR: [
              { claimNumber: { contains: filters.search, mode: 'insensitive' } },
              { description: { contains: filters.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    if (actor.roles.includes(RoleName.POLICYHOLDER) && !actor.roles.includes(RoleName.ADMIN)) {
      where.customerId = actor.customerId || 'none';
    }

    const [items, total] = await Promise.all([
      prisma.claim.findMany({
        where,
        include: {
          policy: { include: { product: { select: { name: true, code: true } } } },
          customer: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
          evidence: { select: { id: true, fileName: true, mimeType: true } },
          assessments: { select: { id: true, recommendedAmount: true, fraudRiskFlag: true } },
          appeals: { select: { id: true, appealNumber: true, status: true, reason: true } },
          settlement: { select: { id: true, settlementNumber: true, status: true, settlementAmount: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.claim.count({ where }),
    ]);

    return { items, total };
  },

  async uploadEvidence(
    claimId: string,
    file: Express.Multer.File,
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const claim = await this.ensureClaimAccess(claimId, actor);
    const saved = await storageAdapter.saveEvidenceFile(claim.id, file);

    const evidence = await prisma.$transaction(async (tx) => {
      const created = await tx.claimEvidence.create({
        data: {
          claimId: claim.id,
          uploadedById: actor.id,
          fileName: saved.originalName,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          storageKey: saved.storageKey,
          checksum: saved.checksum,
          scanStatus: 'CLEAN',
        },
      });

      // If claim was AWAITING_EVIDENCE, automatically transition back to UNDER_REVIEW upon upload
      if (claim.status === ClaimStatus.AWAITING_EVIDENCE) {
        await tx.claim.update({
          where: { id: claim.id },
          data: { status: ClaimStatus.UNDER_REVIEW },
        });
        await tx.claimStatusHistory.create({
          data: {
            claimId: claim.id,
            previousStatus: ClaimStatus.AWAITING_EVIDENCE,
            newStatus: ClaimStatus.UNDER_REVIEW,
            actorId: actor.id,
            reason: `Supporting evidence uploaded (${saved.originalName})`,
          },
        });
      }

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'CLAIM_EVIDENCE_UPLOADED',
          entityType: 'CLAIM_EVIDENCE',
          entityId: created.id,
          newState: { claimId: claim.id, fileName: created.fileName, checksum: created.checksum },
          requestId,
          ipAddress,
        },
        tx
      );

      return created;
    });

    return evidence;
  },

  async getSignedEvidenceUrl(
    claimId: string,
    evidenceId: string,
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const claim = await this.ensureClaimAccess(claimId, actor);
    const evidence = claim.evidence.find((e) => e.id === evidenceId);
    if (!evidence) throw Errors.notFound('Evidence record not found for this claim');

    const signed = storageAdapter.generateSignedUrl(evidence.id, evidence.storageKey, actor.id);

    await auditService.record({
      actorId: actor.id,
      actorRole: actor.roles[0],
      action: 'CLAIM_EVIDENCE_URL_ISSUED',
      entityType: 'CLAIM_EVIDENCE',
      entityId: evidence.id,
      newState: { expiresAt: signed.expiresAt },
      requestId,
      ipAddress,
    });

    return {
      evidenceId: evidence.id,
      fileName: evidence.fileName,
      mimeType: evidence.mimeType,
      downloadUrl: `/api/v1/evidence/signed/${signed.token}`,
      expiresAt: signed.expiresAt,
    };
  },

  async assignOfficer(
    claimId: string,
    officerId: string,
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const claim = await prisma.claim.findUnique({ where: { id: claimId } });
    if (!claim) throw Errors.notFound('Claim not found');

    const officer = await prisma.user.findUnique({
      where: { id: officerId },
      include: { userRoles: { include: { role: true } } },
    });
    if (!officer || !officer.userRoles.some((ur) => ur.role.name === RoleName.CLAIMS_OFFICER || ur.role.name === RoleName.ADMIN)) {
      throw Errors.badRequest('Assignee must be an active Claims Officer');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.claimAssignment.updateMany({
        where: { claimId: claim.id, isActive: true },
        data: { isActive: false },
      });

      const assignment = await tx.claimAssignment.create({
        data: { claimId: claim.id, officerId: officer.id, isActive: true },
      });

      if (claim.status === ClaimStatus.SUBMITTED || claim.status === ClaimStatus.VALIDATING) {
        await tx.claim.update({ where: { id: claim.id }, data: { status: ClaimStatus.UNDER_REVIEW } });
        await tx.claimStatusHistory.create({
          data: {
            claimId: claim.id,
            previousStatus: claim.status,
            newStatus: ClaimStatus.UNDER_REVIEW,
            actorId: actor.id,
            reason: `Assigned to ${officer.firstName} ${officer.lastName}`,
          },
        });
      }

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'CLAIM_ASSIGNED',
          entityType: 'CLAIM',
          entityId: claim.id,
          newState: { officerId: officer.id },
          requestId,
          ipAddress,
        },
        tx
      );

      return assignment;
    });

    return updated;
  },

  async recordAssessment(
    claimId: string,
    input: { findings: string; recommendedAmount: number; coverageVerified: boolean; fraudRiskFlag: boolean },
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const claim = await this.ensureClaimAccess(claimId, actor);
    const matchingCov = claim.policy.coverages[0];

    const calc = await analyticsClient.calculateClaim({
      claim_type: claim.claimType,
      claimed_amount: claim.claimedAmount.toString(),
      coverage_limit: matchingCov ? matchingCov.limitAmount.toString() : '50000.00',
      deductible: claim.policy.deductible.toString(),
      policy_status: claim.policy.status,
      effective_date: claim.policy.effectiveDate.toISOString(),
      expiration_date: claim.policy.expirationDate.toISOString(),
      incident_date: claim.incidentDate.toISOString(),
      coverage_present: Boolean(matchingCov),
      excluded: false,
      rule_version: claim.policy.ruleVersion,
    });

    const assessment = await prisma.$transaction(async (tx) => {
      const created = await tx.claimAssessment.create({
        data: {
          claimId: claim.id,
          assessorId: actor.id,
          findings: input.findings,
          recommendedAmount: input.recommendedAmount.toFixed(2),
          coverageVerified: input.coverageVerified,
          fraudRiskFlag: input.fraudRiskFlag,
          calculationData: calc as unknown as Prisma.InputJsonValue,
        },
      });

      if (claim.status === ClaimStatus.ASSESSMENT_REQUIRED) {
        await tx.claim.update({ where: { id: claim.id }, data: { status: ClaimStatus.UNDER_REVIEW } });
        await tx.claimStatusHistory.create({
          data: {
            claimId: claim.id,
            previousStatus: ClaimStatus.ASSESSMENT_REQUIRED,
            newStatus: ClaimStatus.UNDER_REVIEW,
            actorId: actor.id,
            reason: 'Specialist assessment completed',
          },
        });
      }

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'CLAIM_ASSESSMENT_RECORDED',
          entityType: 'CLAIM_ASSESSMENT',
          entityId: created.id,
          newState: { claimId: claim.id, recommendedAmount: created.recommendedAmount, fraudRiskFlag: input.fraudRiskFlag },
          requestId,
          ipAddress,
        },
        tx
      );

      return created;
    });

    return assessment;
  },

  async decideClaim(
    claimId: string,
    input: { targetStatus: ClaimStatus; reason: string; approvedAmount?: number },
    actor: NonNullable<Express.Request['user']>,
    idempotencyKey?: string,
    requestId?: string,
    ipAddress?: string
  ) {
    if (idempotencyKey) {
      const cached = await prisma.idempotencyKey.findUnique({
        where: { scope_key: { scope: `CLAIM_DECISION:${claimId}`, key: idempotencyKey } },
      });
      if (cached) {
        return { ...(cached.responseBody as object), idempotentReplay: true };
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      // Acquire PostgreSQL row-level exclusive lock to prevent concurrent double approvals
      const lockedRows = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status FROM claims WHERE id = ${claimId} FOR UPDATE
      `;
      if (!lockedRows || lockedRows.length === 0) {
        throw Errors.notFound('Claim not found');
      }

      const currentStatus = lockedRows[0].status as ClaimStatus;

      if (currentStatus === ClaimStatus.APPROVED && input.targetStatus === ClaimStatus.APPROVED) {
        throw Errors.conflict('Claim has already been approved and cannot be approved twice.', 'CLAIM_ALREADY_APPROVED');
      }

      const allowed = ALLOWED_CLAIM_TRANSITIONS[currentStatus] || [];
      if (!allowed.includes(input.targetStatus)) {
        throw Errors.conflict(
          `Invalid state transition from ${currentStatus} to ${input.targetStatus}`,
          'INVALID_STATE_TRANSITION'
        );
      }

      // Enforce evidence completeness before approval (Incident 3 guard)
      if (input.targetStatus === ClaimStatus.APPROVED) {
        const evidenceCount = await tx.claimEvidence.count({ where: { claimId } });
        if (evidenceCount === 0) {
          throw Errors.unprocessable(
            'Cannot approve claim without at least one uploaded supporting evidence document.',
            'MISSING_REQUIRED_EVIDENCE'
          );
        }
      }

      const claimRecord = await tx.claim.findUnique({
        where: { id: claimId },
        include: { customer: { include: { user: true } } },
      });
      if (!claimRecord) throw Errors.notFound('Claim not found');

      let finalApprovedAmount: string | undefined;
      if (input.targetStatus === ClaimStatus.APPROVED) {
        const amt = input.approvedAmount ?? Number(claimRecord.eligibleAmount ?? claimRecord.claimedAmount);
        if (amt <= 0) {
          throw Errors.unprocessable('Approved amount must be greater than zero');
        }
        finalApprovedAmount = amt.toFixed(2);
      }

      const updatedClaim = await tx.claim.update({
        where: { id: claimId },
        data: {
          status: input.targetStatus,
          ...(finalApprovedAmount ? { approvedAmount: finalApprovedAmount } : {}),
          ...(input.targetStatus === ClaimStatus.REJECTED ? { closedAt: new Date() } : {}),
        },
      });

      const decision =
        input.targetStatus === ClaimStatus.APPROVED || input.targetStatus === ClaimStatus.REJECTED
          ? await tx.claimDecision.create({
              data: {
                claimId,
                decidedById: actor.id,
                decision: input.targetStatus,
                reason: input.reason,
                approvedAmount: finalApprovedAmount ?? null,
              },
            })
          : null;

      await tx.claimStatusHistory.create({
        data: {
          claimId,
          previousStatus: currentStatus,
          newStatus: input.targetStatus,
          actorId: actor.id,
          reason: input.reason,
        },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: `CLAIM_TRANSITION_${input.targetStatus}`,
          entityType: 'CLAIM',
          entityId: claimId,
          previousState: { status: currentStatus },
          newState: { status: input.targetStatus, approvedAmount: finalApprovedAmount ?? null },
          reason: input.reason,
          requestId,
          ipAddress,
        },
        tx
      );

      const responsePayload = { claim: updatedClaim, decision };
      if (idempotencyKey) {
        await tx.idempotencyKey.create({
          data: {
            scope: `CLAIM_DECISION:${claimId}`,
            key: idempotencyKey,
            responseCode: 200,
            responseBody: responsePayload as unknown as Prisma.InputJsonValue,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      }

      return { ...responsePayload, user: claimRecord.customer.user };
    });

    await notificationsService.createAndDispatch({
      userId: result.user.id,
      email: result.user.email,
      title: `Claim ${result.claim.claimNumber} Status: ${input.targetStatus}`,
      message: `Your claim ${result.claim.claimNumber} transitioned to ${input.targetStatus}. Reason: ${input.reason}`,
    });

    return { claim: result.claim, decision: result.decision };
  },

  async submitAppeal(
    claimId: string,
    input: { reason: string; additionalNotes?: string },
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const claim = await this.ensureClaimAccess(claimId, actor);
    if (claim.status !== ClaimStatus.REJECTED) {
      throw Errors.conflict(`Appeals can only be submitted for REJECTED claims (current: ${claim.status})`);
    }

    const appealNumber = `APL-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const result = await prisma.$transaction(async (tx) => {
      const appeal = await tx.claimAppeal.create({
        data: {
          appealNumber,
          claimId: claim.id,
          reason: input.reason,
          additionalNotes: input.additionalNotes ?? null,
          status: ClaimStatus.APPEAL_SUBMITTED,
        },
      });

      await tx.claim.update({
        where: { id: claim.id },
        data: { status: ClaimStatus.APPEAL_SUBMITTED, closedAt: null },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          previousStatus: ClaimStatus.REJECTED,
          newStatus: ClaimStatus.APPEAL_SUBMITTED,
          actorId: actor.id,
          reason: `Appeal ${appealNumber} submitted: ${input.reason}`,
        },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'CLAIM_APPEAL_SUBMITTED',
          entityType: 'CLAIM_APPEAL',
          entityId: appeal.id,
          newState: { appealNumber, claimId: claim.id },
          reason: input.reason,
          requestId,
          ipAddress,
        },
        tx
      );

      return appeal;
    });

    return result;
  },

  async decideAppeal(
    claimId: string,
    appealId: string,
    input: { decision: 'APPEAL_APPROVED' | 'APPEAL_REJECTED'; reason: string; approvedAmount?: number },
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const appeal = await prisma.claimAppeal.findFirst({
      where: { id: appealId, claimId },
      include: { claim: { include: { customer: { include: { user: true } } } } },
    });
    if (!appeal) throw Errors.notFound('Appeal not found');
    if (!['APPEAL_SUBMITTED', 'APPEAL_UNDER_REVIEW'].includes(appeal.status)) {
      throw Errors.conflict(`Appeal already finalized as ${appeal.status}`);
    }

    const nextClaimStatus =
      input.decision === 'APPEAL_APPROVED' ? ClaimStatus.APPEAL_APPROVED : ClaimStatus.FINAL_DECISION;

    const updated = await prisma.$transaction(async (tx) => {
      const decidedAppeal = await tx.claimAppeal.update({
        where: { id: appeal.id },
        data: {
          status: input.decision,
          reviewerId: actor.id,
          decisionReason: input.reason,
          decidedAt: new Date(),
        },
      });

      const approvedAmt =
        input.decision === 'APPEAL_APPROVED'
          ? (input.approvedAmount ?? Number(appeal.claim.claimedAmount)).toFixed(2)
          : undefined;

      await tx.claim.update({
        where: { id: claimId },
        data: {
          status: nextClaimStatus,
          ...(approvedAmt ? { approvedAmount: approvedAmt } : {}),
          ...(nextClaimStatus === ClaimStatus.FINAL_DECISION ? { closedAt: new Date() } : {}),
        },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId,
          previousStatus: appeal.claim.status,
          newStatus: nextClaimStatus,
          actorId: actor.id,
          reason: `Appeal decision ${input.decision}: ${input.reason}`,
        },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: `CLAIM_${input.decision}`,
          entityType: 'CLAIM_APPEAL',
          entityId: appeal.id,
          previousState: { status: appeal.status },
          newState: { status: input.decision, approvedAmount: approvedAmt ?? null },
          reason: input.reason,
          requestId,
          ipAddress,
        },
        tx
      );

      return decidedAppeal;
    });

    await notificationsService.createAndDispatch({
      userId: appeal.claim.customer.userId,
      email: appeal.claim.customer.user.email,
      title: `Appeal Decision for ${appeal.claim.claimNumber}`,
      message: `Your appeal ${appeal.appealNumber} was marked ${input.decision}.`,
    });

    return updated;
  },
};
