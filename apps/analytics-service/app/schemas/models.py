from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator


class CoverageSelection(BaseModel):
    code: str = Field(..., min_length=1, max_length=64)
    name: str = Field(..., min_length=1, max_length=128)
    base_rate: Decimal = Field(..., gt=Decimal("0"))
    limit_amount: Decimal = Field(..., gt=Decimal("0"))


class RiskProfileInput(BaseModel):
    age: int = Field(default=35, ge=18, le=110)
    region: str = Field(default="US-EAST", min_length=2, max_length=64)
    prior_claims_count: int = Field(default=0, ge=0, le=50)
    asset_value: Decimal = Field(default=Decimal("50000.00"), gt=Decimal("0"))
    risk_tier: Literal["LOW", "STANDARD", "ELEVATED", "HIGH"] = "STANDARD"


class PremiumCalculationRequest(BaseModel):
    product_code: str = Field(..., min_length=2, max_length=64)
    base_premium: Decimal = Field(..., gt=Decimal("0"))
    deductible: Decimal = Field(..., ge=Decimal("0"))
    min_deductible: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    max_deductible: Decimal = Field(default=Decimal("100000"), gt=Decimal("0"))
    term_months: int = Field(default=12, ge=1, le=60)
    rule_version: str = Field(default="v1.1.0")
    coverages: list[CoverageSelection] = Field(..., min_length=1)
    risk_profile: RiskProfileInput = Field(default_factory=RiskProfileInput)

    @field_validator("deductible")
    @classmethod
    def validate_deductible_non_negative(cls, v: Decimal) -> Decimal:
        if v < Decimal("0"):
            raise ValueError("Deductible cannot be negative")
        return v


class AdjustmentLineItem(BaseModel):
    code: str
    description: str
    amount: Decimal


class CoverageLineItem(BaseModel):
    code: str
    name: str
    limit_amount: Decimal
    premium_share: Decimal


class PremiumCalculationResponse(BaseModel):
    rule_version: str
    product_code: str
    term_months: int
    base_premium: Decimal
    coverage_premium: Decimal
    adjustments_total: Decimal
    total_premium: Decimal
    coverage_items: list[CoverageLineItem]
    adjustments: list[AdjustmentLineItem]
    currency: str = "USD"
    synthetic_rates_notice: str = "Calculated using synthetic configurable rules for demonstration."


class EligibilityCheckRequest(BaseModel):
    product_code: str
    policy_status: str = "ACTIVE"
    effective_date: datetime
    expiration_date: datetime
    check_date: datetime
    requested_coverage_code: str
    active_coverages: list[str] = Field(default_factory=list)
    exclusions: list[str] = Field(default_factory=list)
    incident_exclusion_code: str | None = None
    claimed_amount: Decimal | None = Field(default=None, gt=Decimal("0"))
    coverage_limit: Decimal | None = Field(default=None, gt=Decimal("0"))
    deductible: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    applicant_age: int | None = Field(default=None, ge=0, le=120)
    prior_claims_count: int = Field(default=0, ge=0)
    region: str = "US-EAST"
    rule_version: str = "v1.1.0"


class EligibilityCheckResponse(BaseModel):
    eligible: bool
    reason_codes: list[str]
    messages: list[str]
    rule_version: str
    advisory_only: bool = False


class ClaimCalculationRequest(BaseModel):
    claim_type: str
    claimed_amount: Decimal = Field(..., gt=Decimal("0"))
    coverage_limit: Decimal = Field(..., gt=Decimal("0"))
    deductible: Decimal = Field(..., ge=Decimal("0"))
    policy_status: str = "ACTIVE"
    effective_date: datetime
    expiration_date: datetime
    incident_date: datetime
    coverage_present: bool = True
    excluded: bool = False
    rule_version: str = "v1.1.0"


class ClaimCalculationResponse(BaseModel):
    rule_version: str
    claimed_amount: Decimal
    applicable_coverage_limit: Decimal
    deductible_applied: Decimal
    eligible_amount: Decimal
    potential_settlement_amount: Decimal
    reason_codes: list[str]
    auto_approved: bool = False
    requires_human_review: bool = True


class ClaimRecordForAnalytics(BaseModel):
    claim_id: str
    claim_number: str
    product_code: str
    product_name: str
    status: str
    claimed_amount: Decimal
    approved_amount: Decimal | None = None
    submitted_at: datetime | None = None
    closed_at: datetime | None = None
    created_at: datetime
    customer_id: str


class AnalyticsFilterQuery(BaseModel):
    start_date: date | None = None
    end_date: date | None = None
    product_code: str | None = None
    records: list[ClaimRecordForAnalytics] | None = None
    advisory_only: bool = True
    metadata: dict[str, Any] = Field(default_factory=dict)
