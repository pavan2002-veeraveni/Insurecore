from datetime import date
from fastapi import APIRouter, HTTPException, Query
from app.analytics.claims_analytics import (
    compute_anomaly_indicators,
    compute_claims_summary,
    compute_processing_metrics,
    get_claim_records,
)
from app.schemas.models import (
    ClaimCalculationRequest,
    ClaimCalculationResponse,
    EligibilityCheckRequest,
    EligibilityCheckResponse,
    PremiumCalculationRequest,
    PremiumCalculationResponse,
)
from app.services.eligibility_engine import calculate_claim_payout, check_eligibility
from app.services.premium_engine import calculate_premium
from app.services.rules_registry import RULE_VERSIONS

router = APIRouter(prefix="/api/v1")


@router.post("/premium/calculate", response_model=PremiumCalculationResponse, tags=["Premium Engine"])
def api_calculate_premium(payload: PremiumCalculationRequest) -> PremiumCalculationResponse:
    try:
        return calculate_premium(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/eligibility/check", response_model=EligibilityCheckResponse, tags=["Eligibility Engine"])
def api_check_eligibility(payload: EligibilityCheckRequest) -> EligibilityCheckResponse:
    try:
        return check_eligibility(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/claims/calculate", response_model=ClaimCalculationResponse, tags=["Claim Calculator"])
def api_calculate_claim(payload: ClaimCalculationRequest) -> ClaimCalculationResponse:
    try:
        return calculate_claim_payout(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/rules/versions", tags=["Rules Registry"])
def api_list_rule_versions():
    return {
        "versions": [
            {
                "version": spec["version"],
                "description": spec["description"],
                "effective_from": spec["effective_from"],
                "allowed_regions": spec["allowed_regions"],
                "min_age": spec["min_age"],
                "max_prior_claims": spec["max_prior_claims"],
            }
            for spec in RULE_VERSIONS.values()
        ]
    }


@router.get("/analytics/claims", tags=["Claims Analytics"])
def api_analytics_claims(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    product_code: str | None = Query(default=None),
):
    records = get_claim_records()
    return compute_claims_summary(records, start_date, end_date, product_code)


@router.get("/analytics/processing-time", tags=["Claims Analytics"])
def api_analytics_processing_time(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    product_code: str | None = Query(default=None),
):
    records = get_claim_records()
    return compute_processing_metrics(records, start_date, end_date, product_code)


@router.get("/analytics/anomalies", tags=["Claims Analytics"])
def api_analytics_anomalies(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    product_code: str | None = Query(default=None),
):
    records = get_claim_records()
    return compute_anomaly_indicators(records, start_date, end_date, product_code)


@router.get("/analytics/reports", tags=["Claims Analytics"])
def api_analytics_reports(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    product_code: str | None = Query(default=None),
):
    records = get_claim_records()
    return {
        "advisory_only": True,
        "auto_decision_enabled": False,
        "summary": compute_claims_summary(records, start_date, end_date, product_code),
        "processing": compute_processing_metrics(records, start_date, end_date, product_code),
        "anomalies": compute_anomaly_indicators(records, start_date, end_date, product_code),
    }
