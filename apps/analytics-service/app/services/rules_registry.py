from decimal import Decimal, ROUND_HALF_UP
from typing import TypedDict


class RuleVersionSpec(TypedDict):
    version: str
    description: str
    effective_from: str
    risk_tier_multipliers: dict[str, Decimal]
    region_multipliers: dict[str, Decimal]
    prior_claim_surcharge_rate: Decimal
    deductible_credit_factor: Decimal
    max_deductible_credit_ratio: Decimal
    asset_value_rate_per_10k: Decimal
    allowed_regions: list[str]
    min_age: int
    max_prior_claims: int


RULE_VERSIONS: dict[str, RuleVersionSpec] = {
    "v1.0.0": {
        "version": "v1.0.0",
        "description": "Initial synthetic rating & eligibility rule set",
        "effective_from": "2025-01-01T00:00:00Z",
        "risk_tier_multipliers": {
            "LOW": Decimal("0.92"),
            "STANDARD": Decimal("1.00"),
            "ELEVATED": Decimal("1.18"),
            "HIGH": Decimal("1.35"),
        },
        "region_multipliers": {
            "US-EAST": Decimal("1.00"),
            "US-WEST": Decimal("1.04"),
            "US-CENTRAL": Decimal("0.96"),
        },
        "prior_claim_surcharge_rate": Decimal("0.10"),
        "deductible_credit_factor": Decimal("0.05"),
        "max_deductible_credit_ratio": Decimal("0.20"),
        "asset_value_rate_per_10k": Decimal("12.00"),
        "allowed_regions": ["US-EAST", "US-WEST", "US-CENTRAL"],
        "min_age": 18,
        "max_prior_claims": 5,
    },
    "v1.1.0": {
        "version": "v1.1.0",
        "description": "Updated 2026 synthetic rating rules with refined claim surcharge & deductible credit",
        "effective_from": "2026-01-01T00:00:00Z",
        "risk_tier_multipliers": {
            "LOW": Decimal("0.90"),
            "STANDARD": Decimal("1.00"),
            "ELEVATED": Decimal("1.20"),
            "HIGH": Decimal("1.40"),
        },
        "region_multipliers": {
            "US-EAST": Decimal("1.00"),
            "US-WEST": Decimal("1.05"),
            "US-CENTRAL": Decimal("0.95"),
        },
        "prior_claim_surcharge_rate": Decimal("0.12"),
        "deductible_credit_factor": Decimal("0.07"),
        "max_deductible_credit_ratio": Decimal("0.25"),
        "asset_value_rate_per_10k": Decimal("15.00"),
        "allowed_regions": ["US-EAST", "US-WEST", "US-CENTRAL"],
        "min_age": 18,
        "max_prior_claims": 5,
    },
}

TWO_PLACES = Decimal("0.01")


def quantize_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def get_rule_spec(version: str) -> RuleVersionSpec:
    if version not in RULE_VERSIONS:
        raise ValueError(f"Unsupported rule version: {version}")
    return RULE_VERSIONS[version]
