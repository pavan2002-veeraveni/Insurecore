import { Prisma } from '@prisma/client';
import { RoleName } from '@insurecore/shared-types';
import { CreateQuoteInput } from '@insurecore/validation';
import { prisma } from '../../config/prisma';
import { Errors } from '../../utils/errors';
import { hasAnyRole } from '../../utils/response';
import { auditService } from '../audit/audit.service';
import { analyticsClient } from '../integrations/analytics.client';

export const quotesService = {
  async createQuote(
    input: CreateQuoteInput,
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    let targetCustomerId = actor.customerId;
    let agentId: string | null = null;

    if (actor.roles.includes(RoleName.AGENT) || actor.roles.includes(RoleName.ADMIN)) {
      if (!input.customerId && !targetCustomerId) {
        throw Errors.badRequest('customerId is required when an agent creates a quote');
      }
      targetCustomerId = input.customerId || targetCustomerId;
      agentId = actor.agentId ?? null;

      if (actor.roles.includes(RoleName.AGENT) && !actor.roles.includes(RoleName.ADMIN) && actor.agentId && targetCustomerId) {
        const assigned = await prisma.agentCustomerAssignment.findUnique({
          where: { agentId_customerId: { agentId: actor.agentId, customerId: targetCustomerId } },
        });
        if (!assigned?.isActive) {
          throw Errors.forbidden('Agent is not assigned to this customer');
        }
      }
    }

    if (!targetCustomerId) {
      throw Errors.badRequest('Customer profile is required to create a quote');
    }

    const product = await prisma.insuranceProduct.findUnique({
      where: { id: input.productId },
      include: {
        productCoverages: { include: { coverage: true } },
        exclusions: true,
        premiumRules: { include: { versions: { where: { isActive: true }, take: 1 } } },
      },
    });
    if (!product || !product.isActive) {
      throw Errors.notFound('Active insurance product not found');
    }

    const minDed = Number(product.minDeductible);
    const maxDed = Number(product.maxDeductible);
    if (input.deductible < minDed || input.deductible > maxDed) {
      throw Errors.unprocessable(
        `Deductible $${input.deductible} must be between $${minDed} and $${maxDed} for ${product.name}.`,
        'DEDUCTIBLE_OUT_OF_RANGE'
      );
    }

    // Ensure all required coverages + requested coverages are valid
    const productCovMap = new Map(product.productCoverages.map((pc) => [pc.coverage.code, pc]));
    const selectedCodes = new Set(input.coverageCodes);
    for (const pc of product.productCoverages) {
      if (pc.isRequired) selectedCodes.add(pc.coverage.code);
    }

    const selectedCoverages = Array.from(selectedCodes).map((code) => {
      const match = productCovMap.get(code);
      if (!match) {
        throw Errors.unprocessable(`Coverage ${code} is not available on product ${product.code}`);
      }
      return match;
    });

    const ruleVersion = product.premiumRules[0]?.versions[0]?.versionTag || 'v1.1.0';
    const now = new Date();
    const effective = input.effectiveDate ? new Date(input.effectiveDate) : now;
    const expiration = new Date(effective.getTime() + input.termMonths * 30 * 24 * 60 * 60 * 1000);

    const [calc, eligibility] = await Promise.all([
      analyticsClient.calculatePremium({
        product_code: product.code,
        base_premium: product.basePremium.toString(),
        deductible: input.deductible.toFixed(2),
        min_deductible: product.minDeductible.toString(),
        max_deductible: product.maxDeductible.toString(),
        term_months: input.termMonths,
        rule_version: ruleVersion,
        coverages: selectedCoverages.map((sc) => ({
          code: sc.coverage.code,
          name: sc.coverage.name,
          base_rate: sc.coverage.baseRate.toString(),
          limit_amount: sc.limitAmount.toString(),
        })),
        risk_profile: {
          age: input.riskProfile.age ?? 35,
          region: input.riskProfile.region,
          prior_claims_count: input.riskProfile.priorClaimsCount,
          asset_value: input.riskProfile.assetValue.toFixed(2),
          risk_tier: input.riskProfile.riskTier,
        },
      }),
      analyticsClient.checkEligibility({
        product_code: product.code,
        policy_status: 'ACTIVE',
        effective_date: effective.toISOString(),
        expiration_date: expiration.toISOString(),
        check_date: effective.toISOString(),
        requested_coverage_code: selectedCoverages[0].coverage.code,
        active_coverages: selectedCoverages.map((sc) => sc.coverage.code),
        exclusions: product.exclusions.map((e) => e.code),
        applicant_age: input.riskProfile.age ?? 35,
        prior_claims_count: input.riskProfile.priorClaimsCount,
        region: input.riskProfile.region,
        rule_version: ruleVersion,
      }),
    ]);

    const quoteNumber = `QT-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const validUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const quote = await prisma.$transaction(async (tx) => {
      const created = await tx.quote.create({
        data: {
          quoteNumber,
          customerId: targetCustomerId!,
          productId: product.id,
          agentId,
          status: 'CALCULATED',
          ruleVersion: calc.rule_version,
          deductible: input.deductible.toFixed(2),
          termMonths: input.termMonths,
          basePremium: calc.base_premium,
          coveragePremium: calc.coverage_premium,
          adjustmentsTotal: calc.adjustments_total,
          totalPremium: calc.total_premium,
          riskProfileJson: input.riskProfile as Prisma.InputJsonValue,
          calculationBreakdown: calc as unknown as Prisma.InputJsonValue,
          eligibilityResult: eligibility as unknown as Prisma.InputJsonValue,
          validUntil,
          items: {
            create: calc.coverage_items.map((item) => ({
              coverageCode: item.code,
              coverageName: item.name,
              limitAmount: item.limit_amount,
              premiumShare: item.premium_share,
            })),
          },
          versions: {
            create: {
              versionNumber: 1,
              ruleVersion: calc.rule_version,
              totalPremium: calc.total_premium,
              calculationBreakdown: calc as unknown as Prisma.InputJsonValue,
            },
          },
        },
        include: { items: true, product: true },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'QUOTE_CREATED',
          entityType: 'QUOTE',
          entityId: created.id,
          newState: {
            quoteNumber: created.quoteNumber,
            totalPremium: created.totalPremium,
            ruleVersion: created.ruleVersion,
            eligible: eligibility.eligible,
          },
          requestId,
          ipAddress,
        },
        tx
      );

      return created;
    });

    return quote;
  },

  async listQuotes(actor: NonNullable<Express.Request['user']>, page: number, limit: number, status?: string) {
    const where: Prisma.QuoteWhereInput = {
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
      prisma.quote.findMany({
        where,
        include: {
          product: { select: { id: true, code: true, name: true, category: true } },
          customer: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
          items: true,
          underwritingApp: { select: { id: true, applicationNumber: true, status: true, riskScore: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.quote.count({ where }),
    ]);

    return { items, total };
  },

  async getQuoteById(quoteId: string, actor: NonNullable<Express.Request['user']>) {
    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        product: { include: { exclusions: true, productCoverages: { include: { coverage: true } } } },
        customer: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } } },
        items: true,
        versions: true,
        underwritingApp: { include: { decisions: true, reviews: true } },
      },
    });
    if (!quote) throw Errors.notFound('Quote not found');

    const isStaff = hasAnyRole(actor.roles, [RoleName.ADMIN, RoleName.UNDERWRITER]);
    if (!isStaff) {
      const ownsQuote = actor.customerId && quote.customerId === actor.customerId;
      const agentAllowed =
        actor.agentId &&
        (quote.agentId === actor.agentId ||
          Boolean(
            await prisma.agentCustomerAssignment.findUnique({
              where: { agentId_customerId: { agentId: actor.agentId, customerId: quote.customerId } },
            })
          ));
      if (!ownsQuote && !agentAllowed) {
        throw Errors.forbidden('You cannot view another customer quote');
      }
    }

    return quote;
  },

  async submitQuoteForUnderwriting(
    quoteId: string,
    actor: NonNullable<Express.Request['user']>,
    requestId?: string,
    ipAddress?: string
  ) {
    const quote = await this.getQuoteById(quoteId, actor);
    if (!['CALCULATED', 'INFO_REQUESTED'].includes(quote.status)) {
      throw Errors.conflict(`Quote in status ${quote.status} cannot be submitted for underwriting`);
    }

    const eligibility = quote.eligibilityResult as { eligible?: boolean; reason_codes?: string[] };
    if (eligibility && eligibility.eligible === false) {
      throw Errors.unprocessable(
        `Quote failed eligibility rules: ${(eligibility.reason_codes || []).join(', ')}`,
        'QUOTE_INELIGIBLE'
      );
    }

    const riskProfile = quote.riskProfileJson as { priorClaimsCount?: number; riskTier?: string };
    const baseScore = riskProfile.riskTier === 'HIGH' ? 75 : riskProfile.riskTier === 'ELEVATED' ? 58 : riskProfile.riskTier === 'LOW' ? 20 : 35;
    const riskScore = Math.min(99, baseScore + (riskProfile.priorClaimsCount || 0) * 10);

    const underwriter = await prisma.user.findFirst({
      where: { userRoles: { some: { role: { name: RoleName.UNDERWRITER } } }, isActive: true },
      select: { id: true },
    });

    const result = await prisma.$transaction(async (tx) => {
      const updatedQuote = await tx.quote.update({
        where: { id: quote.id },
        data: { status: 'SUBMITTED_FOR_UNDERWRITING' },
      });

      const appNumber = `UW-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
      const application = await tx.underwritingApplication.upsert({
        where: { quoteId: quote.id },
        create: {
          applicationNumber: appNumber,
          quoteId: quote.id,
          assignedUnderwriterId: underwriter?.id ?? null,
          status: 'PENDING_REVIEW',
          riskScore,
        },
        update: {
          status: 'PENDING_REVIEW',
          riskScore,
        },
      });

      await auditService.record(
        {
          actorId: actor.id,
          actorRole: actor.roles[0],
          action: 'QUOTE_SUBMITTED_FOR_UNDERWRITING',
          entityType: 'UNDERWRITING_APPLICATION',
          entityId: application.id,
          previousState: { quoteStatus: quote.status },
          newState: { quoteStatus: updatedQuote.status, applicationNumber: application.applicationNumber },
          requestId,
          ipAddress,
        },
        tx
      );

      return { quote: updatedQuote, application };
    });

    return result;
  },
};
