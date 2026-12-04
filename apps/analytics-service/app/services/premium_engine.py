from decimal import Decimal
from app.schemas.models import (
    AdjustmentLineItem,
    CoverageLineItem,
    PremiumCalculationRequest,
    PremiumCalculationResponse,
)
from app.services.rules_registry import get_rule_spec, quantize_money


def calculate_premium(req: PremiumCalculationRequest) -> PremiumCalculationResponse:
    if req.deductible < req.min_deductible or req.deductible > req.max_deductible:
        raise ValueError(
            f"Deductible {req.deductible} is outside allowed bounds [{req.min_deductible}, {req.max_deductible}]"
        )

    spec = get_rule_spec(req.rule_version)
    term_factor = Decimal(req.term_months) / Decimal("12")

    base_for_term = quantize_money(req.base_premium * term_factor)

    coverage_items: list[CoverageLineItem] = []
    coverage_total = Decimal("0.00")
    for cov in req.coverages:
        cov_share = quantize_money(cov.base_rate * term_factor)
        coverage_total += cov_share
        coverage_items.append(
            CoverageLineItem(
                code=cov.code,
                name=cov.name,
                limit_amount=quantize_money(cov.limit_amount),
                premium_share=cov_share,
            )
        )

    subtotal = base_for_term + coverage_total
    adjustments: list[AdjustmentLineItem] = []

    # 1. Risk tier adjustment
    tier_mult = spec["risk_tier_multipliers"].get(req.risk_profile.risk_tier, Decimal("1.00"))
    tier_adj = quantize_money(subtotal * (tier_mult - Decimal("1.00")))
    if tier_adj != Decimal("0.00"):
        adjustments.append(
            AdjustmentLineItem(
                code="RISK_TIER_ADJ",
                description=f"Risk tier {req.risk_profile.risk_tier} multiplier ({tier_mult})",
                amount=tier_adj,
            )
        )

    # 2. Region adjustment
    region_mult = spec["region_multipliers"].get(req.risk_profile.region, Decimal("1.02"))
    region_adj = quantize_money(subtotal * (region_mult - Decimal("1.00")))
    if region_adj != Decimal("0.00"):
        adjustments.append(
            AdjustmentLineItem(
                code="REGION_ADJ",
                description=f"Regional factor for {req.risk_profile.region} ({region_mult})",
                amount=region_adj,
            )
        )

    # 3. Prior claims surcharge
    if req.risk_profile.prior_claims_count > 0:
        claims_adj = quantize_money(
            subtotal * spec["prior_claim_surcharge_rate"] * Decimal(req.risk_profile.prior_claims_count)
        )
        adjustments.append(
            AdjustmentLineItem(
                code="PRIOR_CLAIMS_SURCHARGE",
                description=f"Prior claims surcharge ({req.risk_profile.prior_claims_count} claims)",
                amount=claims_adj,
            )
        )

    # 4. Asset value exposure surcharge (above 25,000 baseline)
    baseline_asset = Decimal("25000.00")
    if req.risk_profile.asset_value > baseline_asset:
        excess_units = (req.risk_profile.asset_value - baseline_asset) / Decimal("10000.00")
        asset_adj = quantize_money(excess_units * spec["asset_value_rate_per_10k"] * term_factor)
        if asset_adj > Decimal("0.00"):
            adjustments.append(
                AdjustmentLineItem(
                    code="ASSET_EXPOSURE_ADJ",
                    description="Asset value exposure adjustment above $25,000 baseline",
                    amount=asset_adj,
                )
            )

    # 5. Deductible credit (capped by max_deductible_credit_ratio)
    if req.deductible > Decimal("0.00"):
        raw_credit = req.deductible * spec["deductible_credit_factor"] * term_factor
        max_credit = subtotal * spec["max_deductible_credit_ratio"]
        credit_amount = -quantize_money(min(raw_credit, max_credit))
        if credit_amount != Decimal("0.00"):
            adjustments.append(
                AdjustmentLineItem(
                    code="DEDUCTIBLE_CREDIT",
                    description=f"Deductible credit for ${quantize_money(req.deductible)} deductible",
                    amount=credit_amount,
                )
            )

    adjustments_total = quantize_money(sum((a.amount for a in adjustments), Decimal("0.00")))
    total_premium = quantize_money(max(Decimal("50.00"), subtotal + adjustments_total))

    return PremiumCalculationResponse(
        rule_version=spec["version"],
        product_code=req.product_code,
        term_months=req.term_months,
        base_premium=base_for_term,
        coverage_premium=quantize_money(coverage_total),
        adjustments_total=adjustments_total,
        total_premium=total_premium,
        coverage_items=coverage_items,
        adjustments=adjustments,
    )
