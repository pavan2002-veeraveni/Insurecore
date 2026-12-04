import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  phone: z.string().min(7).max(30).optional(),
  dateOfBirth: z.string().optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  newPassword: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/),
});

export const createQuoteSchema = z.object({
  productId: z.string().uuid(),
  customerId: z.string().uuid().optional(),
  coverageCodes: z.array(z.string().min(1)).min(1),
  deductible: z.number().nonnegative().max(100000),
  termMonths: z.number().int().min(1).max(60).default(12),
  riskProfile: z.object({
    age: z.number().int().min(18).max(110).optional(),
    region: z.string().min(2).max(64).default('US-EAST'),
    priorClaimsCount: z.number().int().min(0).max(50).default(0),
    assetValue: z.number().positive().max(100000000).default(50000),
    riskTier: z.enum(['LOW', 'STANDARD', 'ELEVATED', 'HIGH']).default('STANDARD'),
  }),
  effectiveDate: z.string().datetime().optional(),
});

export const underwritingDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'INFO_REQUESTED']),
  reason: z.string().min(5).max(2000),
  conditions: z.string().max(2000).optional(),
  adjustedPremium: z.number().positive().optional(),
});

export const issuePolicySchema = z.object({
  quoteId: z.string().uuid(),
  effectiveDate: z.string().datetime().optional(),
  paymentMethodToken: z.string().min(3).max(128).default('sandbox_card_visa_4242'),
});

export const endorsementRequestSchema = z.object({
  endorsementType: z.enum(['ADD_COVERAGE', 'MODIFY_DEDUCTIBLE', 'UPDATE_BENEFICIARY', 'ADDRESS_CHANGE']),
  description: z.string().min(5).max(2000),
  requestedChanges: z.record(z.unknown()),
});

export const renewalRequestSchema = z.object({
  termMonths: z.number().int().min(1).max(60).default(12),
  notes: z.string().max(1000).optional(),
});

export const createClaimSchema = z.object({
  policyId: z.string().uuid(),
  claimType: z.string().min(2).max(100),
  incidentDate: z.string().datetime(),
  incidentLocation: z.string().min(2).max(255),
  description: z.string().min(10).max(4000),
  claimedAmount: z.number().positive().max(50000000),
  submitImmediately: z.boolean().default(true),
  items: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        category: z.string().min(1).max(100),
        claimedAmount: z.number().positive(),
        description: z.string().max(500).optional(),
      })
    )
    .optional(),
});

export const claimDecisionSchema = z.object({
  targetStatus: z.enum([
    'VALIDATING',
    'UNDER_REVIEW',
    'ASSESSMENT_REQUIRED',
    'AWAITING_EVIDENCE',
    'APPROVED',
    'REJECTED',
  ]),
  reason: z.string().min(5).max(2000),
  approvedAmount: z.number().nonnegative().optional(),
});

export const claimAssessmentSchema = z.object({
  findings: z.string().min(10).max(4000),
  recommendedAmount: z.number().nonnegative(),
  coverageVerified: z.boolean(),
  fraudRiskFlag: z.boolean().default(false),
});

export const claimAppealSchema = z.object({
  reason: z.string().min(10).max(4000),
  additionalNotes: z.string().max(2000).optional(),
});

export const appealDecisionSchema = z.object({
  decision: z.enum(['APPEAL_APPROVED', 'APPEAL_REJECTED']),
  reason: z.string().min(5).max(2000),
  approvedAmount: z.number().nonnegative().optional(),
});

export const createSettlementSchema = z.object({
  claimId: z.string().uuid(),
  settlementAmount: z.number().positive(),
  payeeName: z.string().min(2).max(200),
  payeeAccountRef: z.string().min(4).max(100),
  notes: z.string().max(1000).optional(),
});

export const processSettlementSchema = z.object({
  paymentMethod: z.enum(['ACH_SANDBOX', 'WIRE_SANDBOX', 'CHECK_SANDBOX']).default('ACH_SANDBOX'),
  simulateFailure: z.boolean().default(false),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(120).optional(),
  status: z.string().max(64).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateQuoteInput = z.infer<typeof createQuoteSchema>;
export type UnderwritingDecisionInput = z.infer<typeof underwritingDecisionSchema>;
export type IssuePolicyInput = z.infer<typeof issuePolicySchema>;
export type CreateClaimInput = z.infer<typeof createClaimSchema>;
export type ClaimDecisionInput = z.infer<typeof claimDecisionSchema>;
