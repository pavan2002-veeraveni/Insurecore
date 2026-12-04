export const RoleName = {
  POLICYHOLDER: 'POLICYHOLDER',
  AGENT: 'AGENT',
  UNDERWRITER: 'UNDERWRITER',
  CLAIMS_OFFICER: 'CLAIMS_OFFICER',
  FINANCE_OFFICER: 'FINANCE_OFFICER',
  ADMIN: 'ADMIN',
} as const;

export type RoleName = (typeof RoleName)[keyof typeof RoleName];

export const ClaimStatus = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  VALIDATING: 'VALIDATING',
  UNDER_REVIEW: 'UNDER_REVIEW',
  ASSESSMENT_REQUIRED: 'ASSESSMENT_REQUIRED',
  AWAITING_EVIDENCE: 'AWAITING_EVIDENCE',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  SETTLEMENT_PENDING: 'SETTLEMENT_PENDING',
  SETTLEMENT_PROCESSING: 'SETTLEMENT_PROCESSING',
  SETTLED: 'SETTLED',
  APPEAL_SUBMITTED: 'APPEAL_SUBMITTED',
  APPEAL_UNDER_REVIEW: 'APPEAL_UNDER_REVIEW',
  APPEAL_APPROVED: 'APPEAL_APPROVED',
  APPEAL_REJECTED: 'APPEAL_REJECTED',
  FINAL_DECISION: 'FINAL_DECISION',
} as const;

export type ClaimStatus = (typeof ClaimStatus)[keyof typeof ClaimStatus];

export const ALLOWED_CLAIM_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['VALIDATING'],
  VALIDATING: ['UNDER_REVIEW', 'AWAITING_EVIDENCE', 'REJECTED'],
  UNDER_REVIEW: ['ASSESSMENT_REQUIRED', 'AWAITING_EVIDENCE', 'APPROVED', 'REJECTED'],
  ASSESSMENT_REQUIRED: ['UNDER_REVIEW', 'AWAITING_EVIDENCE'],
  AWAITING_EVIDENCE: ['UNDER_REVIEW', 'REJECTED'],
  APPROVED: ['SETTLEMENT_PENDING'],
  REJECTED: ['APPEAL_SUBMITTED'],
  SETTLEMENT_PENDING: ['SETTLEMENT_PROCESSING'],
  SETTLEMENT_PROCESSING: ['SETTLED', 'SETTLEMENT_PENDING'],
  SETTLED: [],
  APPEAL_SUBMITTED: ['APPEAL_UNDER_REVIEW'],
  APPEAL_UNDER_REVIEW: ['APPEAL_APPROVED', 'APPEAL_REJECTED'],
  APPEAL_APPROVED: ['SETTLEMENT_PENDING'],
  APPEAL_REJECTED: ['FINAL_DECISION'],
  FINAL_DECISION: [],
};

export const QuoteStatus = {
  DRAFT: 'DRAFT',
  CALCULATED: 'CALCULATED',
  SUBMITTED_FOR_UNDERWRITING: 'SUBMITTED_FOR_UNDERWRITING',
  UNDERWRITING_APPROVED: 'UNDERWRITING_APPROVED',
  UNDERWRITING_REJECTED: 'UNDERWRITING_REJECTED',
  INFO_REQUESTED: 'INFO_REQUESTED',
  ISSUED: 'ISSUED',
  EXPIRED: 'EXPIRED',
} as const;

export type QuoteStatus = (typeof QuoteStatus)[keyof typeof QuoteStatus];

export const PolicyStatus = {
  ACTIVE: 'ACTIVE',
  PENDING_RENEWAL: 'PENDING_RENEWAL',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
  SUSPENDED: 'SUSPENDED',
} as const;

export type PolicyStatus = (typeof PolicyStatus)[keyof typeof PolicyStatus];

export const SettlementStatus = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;

export type SettlementStatus = (typeof SettlementStatus)[keyof typeof SettlementStatus];

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
  requestId: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Array<{ field?: string; message: string }>;
  };
  requestId: string;
}

export interface AuthenticatedUserDTO {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: RoleName[];
  customerId?: string | null;
  agentId?: string | null;
}
