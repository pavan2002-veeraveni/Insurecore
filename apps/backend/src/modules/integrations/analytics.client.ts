import { env } from '../../config/env';
import { Errors } from '../../utils/errors';

export interface PremiumCalcPayload {
  product_code: string;
  base_premium: string;
  deductible: string;
  min_deductible: string;
  max_deductible: string;
  term_months: number;
  rule_version: string;
  coverages: Array<{
    code: string;
    name: string;
    base_rate: string;
    limit_amount: string;
  }>;
  risk_profile: {
    age?: number;
    region: string;
    prior_claims_count: number;
    asset_value: string;
    risk_tier: 'LOW' | 'STANDARD' | 'ELEVATED' | 'HIGH';
  };
}

export interface PremiumCalcResult {
  rule_version: string;
  product_code: string;
  term_months: number;
  base_premium: string;
  coverage_premium: string;
  adjustments_total: string;
  total_premium: string;
  coverage_items: Array<{
    code: string;
    name: string;
    limit_amount: string;
    premium_share: string;
  }>;
  adjustments: Array<{
    code: string;
    description: string;
    amount: string;
  }>;
}

export interface EligibilityPayload {
  product_code: string;
  policy_status: string;
  effective_date: string;
  expiration_date: string;
  check_date: string;
  requested_coverage_code: string;
  active_coverages: string[];
  exclusions: string[];
  incident_exclusion_code?: string;
  claimed_amount?: string;
  coverage_limit?: string;
  deductible?: string;
  applicant_age?: number;
  prior_claims_count?: number;
  region?: string;
  rule_version?: string;
}

export interface EligibilityResult {
  eligible: boolean;
  reason_codes: string[];
  messages: string[];
  rule_version: string;
}

export interface ClaimCalcPayload {
  claim_type: string;
  claimed_amount: string;
  coverage_limit: string;
  deductible: string;
  policy_status: string;
  effective_date: string;
  expiration_date: string;
  incident_date: string;
  coverage_present: boolean;
  excluded: boolean;
  rule_version?: string;
}

export interface ClaimCalcResult {
  rule_version: string;
  claimed_amount: string;
  applicable_coverage_limit: string;
  deductible_applied: string;
  eligible_amount: string;
  potential_settlement_amount: string;
  reason_codes: string[];
  auto_approved: boolean;
  requires_human_review: boolean;
}

async function callAnalytics<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${env.analyticsServiceUrl}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Key': env.analyticsInternalApiKey,
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      const detail = await res.text();
      if (res.status === 422) {
        throw Errors.unprocessable(`Calculation engine rejected input: ${detail}`);
      }
      throw Errors.serviceUnavailable(`Analytics service error (${res.status}): ${detail}`);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw Errors.serviceUnavailable('Analytics calculation service timed out');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export const analyticsClient = {
  calculatePremium(payload: PremiumCalcPayload) {
    return callAnalytics<PremiumCalcResult>('/api/v1/premium/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  checkEligibility(payload: EligibilityPayload) {
    return callAnalytics<EligibilityResult>('/api/v1/eligibility/check', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  calculateClaim(payload: ClaimCalcPayload) {
    return callAnalytics<ClaimCalcResult>('/api/v1/claims/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getClaimsSummary(queryString = '') {
    return callAnalytics<Record<string, unknown>>(`/api/v1/analytics/claims${queryString}`);
  },
  getProcessingTime(queryString = '') {
    return callAnalytics<Record<string, unknown>>(`/api/v1/analytics/processing-time${queryString}`);
  },
  getAnomalies(queryString = '') {
    return callAnalytics<Record<string, unknown>>(`/api/v1/analytics/anomalies${queryString}`);
  },
  getReports(queryString = '') {
    return callAnalytics<Record<string, unknown>>(`/api/v1/analytics/reports${queryString}`);
  },
};
