from datetime import timezone
from decimal import Decimal
from app.schemas.models import (
    ClaimCalculationRequest,
    ClaimCalculationResponse,
    EligibilityCheckRequest,
    EligibilityCheckResponse,
)
from app.services.rules_registry import get_rule_spec, quantize_money


def _ensure_utc(dt):
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def check_eligibility(req: EligibilityCheckRequest) -> EligibilityCheckResponse:
    spec = get_rule_spec(req.rule_version)
    reason_codes: list[str] = []
    messages: list[str] = []

    effective = _ensure_utc(req.effective_date)
    expiration = _ensure_utc(req.expiration_date)
    check_dt = _ensure_utc(req.check_date)

    # 1. Policy status check
    if req.policy_status != "ACTIVE":
        reason_codes.append("POLICY_NOT_ACTIVE")
        messages.append(f"Policy status is {req.policy_status}; only ACTIVE policies qualify.")

    # 2. Policy effective & expiration date boundaries
    if check_dt < effective:
        reason_codes.append("POLICY_NOT_YET_EFFECTIVE")
        messages.append("Check/incident date is before policy effective date.")
    if check_dt > expiration:
        reason_codes.append("POLICY_EXPIRED")
        messages.append("Policy has expired as of the check/incident date.")

    # 3. Coverage presence check
    if req.requested_coverage_code not in req.active_coverages:
        reason_codes.append("COVERAGE_NOT_INCLUDED")
        messages.append(f"Coverage {req.requested_coverage_code} is not active on this policy/quote.")

    # 4. Exclusions check
    if req.incident_exclusion_code and req.incident_exclusion_code in req.exclusions:
        reason_codes.append("EXCLUDED_PERIL")
        messages.append(f"Incident falls under policy exclusion: {req.incident_exclusion_code}.")

    # 5. Applicant age & prior claims rules (when provided for quote/underwriting)
    if req.applicant_age is not None and req.applicant_age < spec["min_age"]:
        reason_codes.append("AGE_BELOW_MINIMUM")
        messages.append(f"Applicant age {req.applicant_age} is below minimum {spec['min_age']}.")

    if req.prior_claims_count > spec["max_prior_claims"]:
        reason_codes.append("EXCESSIVE_PRIOR_CLAIMS")
        messages.append(
            f"Prior claims count {req.prior_claims_count} exceeds threshold {spec['max_prior_claims']}."
        )

    if req.region not in spec["allowed_regions"]:
        reason_codes.append("UNSUPPORTED_REGION")
        messages.append(f"Region {req.region} is outside supported territories.")

    # 6. Coverage limit vs deductible sanity check
    if req.claimed_amount is not None and req.claimed_amount <= req.deductible:
        reason_codes.append("BELOW_DEDUCTIBLE")
        messages.append("Claimed amount does not exceed policy deductible.")

    if req.claimed_amount is not None and req.coverage_limit is not None and req.claimed_amount > req.coverage_limit:
        # Still eligible up to coverage limit, but record boundary notice
        reason_codes.append("EXCEEDS_COVERAGE_LIMIT_CAPPED")
        messages.append("Claimed amount exceeds coverage limit and will be capped at policy limit.")

    blocking_codes = {
        "POLICY_NOT_ACTIVE",
        "POLICY_NOT_YET_EFFECTIVE",
        "POLICY_EXPIRED",
        "COVERAGE_NOT_INCLUDED",
        "EXCLUDED_PERIL",
        "AGE_BELOW_MINIMUM",
        "EXCESSIVE_PRIOR_CLAIMS",
        "UNSUPPORTED_REGION",
        "BELOW_DEDUCTIBLE",
    }
    eligible = not any(code in blocking_codes for code in reason_codes)
    if eligible and not reason_codes:
        reason_codes.append("ELIGIBLE_STANDARD")
        messages.append("All policy, date, coverage, and rule eligibility checks passed.")

    return EligibilityCheckResponse(
        eligible=eligible,
        reason_codes=reason_codes,
        messages=messages,
        rule_version=spec["version"],
    )


def calculate_claim_payout(req: ClaimCalculationRequest) -> ClaimCalculationResponse:
    spec = get_rule_spec(req.rule_version)
    effective = _ensure_utc(req.effective_date)
    expiration = _ensure_utc(req.expiration_date)
    incident = _ensure_utc(req.incident_date)

    reason_codes: list[str] = []

    if req.policy_status != "ACTIVE":
        reason_codes.append("POLICY_NOT_ACTIVE")
    if incident < effective or incident > expiration:
        reason_codes.append("OUTSIDE_POLICY_PERIOD")
    if not req.coverage_present:
        reason_codes.append("COVERAGE_NOT_PRESENT")
    if req.excluded:
        reason_codes.append("EXCLUDED_PERIL")

    if reason_codes:
        return ClaimCalculationResponse(
            rule_version=spec["version"],
            claimed_amount=quantize_money(req.claimed_amount),
            applicable_coverage_limit=quantize_money(req.coverage_limit),
            deductible_applied=quantize_money(req.deductible),
            eligible_amount=Decimal("0.00"),
            potential_settlement_amount=Decimal("0.00"),
            reason_codes=reason_codes,
            auto_approved=False,
            requires_human_review=True,
        )

    net_after_deductible = max(Decimal("0.00"), req.claimed_amount - req.deductible)
    potential_settlement = min(net_after_deductible, req.coverage_limit)

    if req.claimed_amount <= req.deductible:
        reason_codes.append("WITHIN_DEDUCTIBLE")
    elif net_after_deductible > req.coverage_limit:
        reason_codes.append("CAPPED_AT_COVERAGE_LIMIT")
    else:
        reason_codes.append("ELIGIBLE_FOR_REVIEW")

    return ClaimCalculationResponse(
        rule_version=spec["version"],
        claimed_amount=quantize_money(req.claimed_amount),
        applicable_coverage_limit=quantize_money(req.coverage_limit),
        deductible_applied=quantize_money(req.deductible),
        eligible_amount=quantize_money(potential_settlement),
        potential_settlement_amount=quantize_money(potential_settlement),
        reason_codes=reason_codes,
        auto_approved=False,
        requires_human_review=True,
    )
