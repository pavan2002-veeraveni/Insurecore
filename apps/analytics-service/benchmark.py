"""InsureCore Python Decimal Rating & Eligibility Benchmark + Sample I/O."""
from datetime import datetime, timezone
from decimal import Decimal
import json
import statistics
import time

from app.schemas.models import (
    CoverageSelection,
    EligibilityCheckRequest,
    PremiumCalculationRequest,
    RiskProfileInput,
)
from app.services.eligibility_engine import check_eligibility
from app.services.premium_engine import calculate_premium


def run_benchmark(iterations: int = 1000) -> dict:
    sample_premium_req = PremiumCalculationRequest(
        product_code="AUTO_COMP_V1",
        base_premium=Decimal("420.00"),
        deductible=Decimal("500.00"),
        min_deductible=Decimal("250.00"),
        max_deductible=Decimal("2500.00"),
        term_months=12,
        rule_version="v1.1.0",
        coverages=[
            CoverageSelection(
                code="AUTO_COLLISION",
                name="Auto Collision",
                base_rate=Decimal("280.00"),
                limit_amount=Decimal("50000.00"),
            ),
            CoverageSelection(
                code="AUTO_LIABILITY",
                name="Auto Liability",
                base_rate=Decimal("220.00"),
                limit_amount=Decimal("100000.00"),
            ),
        ],
        risk_profile=RiskProfileInput(
            age=34,
            region="US-EAST",
            prior_claims_count=0,
            asset_value=Decimal("35000.00"),
            risk_tier="STANDARD",
        ),
    )

    sample_elig_req = EligibilityCheckRequest(
        product_code="AUTO_COMP_V1",
        policy_status="ACTIVE",
        effective_date=datetime(2026, 1, 1, tzinfo=timezone.utc),
        expiration_date=datetime(2027, 1, 1, tzinfo=timezone.utc),
        check_date=datetime(2026, 6, 1, tzinfo=timezone.utc),
        requested_coverage_code="AUTO_COLLISION",
        active_coverages=["AUTO_COLLISION", "AUTO_LIABILITY"],
        exclusions=["EXCL_RACING"],
        claimed_amount=Decimal("3200.00"),
        coverage_limit=Decimal("50000.00"),
        deductible=Decimal("500.00"),
        applicant_age=34,
        prior_claims_count=0,
        region="US-EAST",
        rule_version="v1.1.0",
    )

    latencies_ms = []
    sample_prem_out = None
    sample_elig_out = None

    t0 = time.perf_counter()
    for i in range(iterations):
        start = time.perf_counter()
        sample_prem_out = calculate_premium(sample_premium_req)
        sample_elig_out = check_eligibility(sample_elig_req)
        latencies_ms.append((time.perf_counter() - start) * 1000.0)
    total_sec = time.perf_counter() - t0

    return {
        "iterations": iterations,
        "total_seconds": round(total_sec, 4),
        "ops_per_second": round(iterations / total_sec, 2),
        "p50_ms": round(statistics.median(latencies_ms), 4),
        "p95_ms": round(sorted(latencies_ms)[int(iterations * 0.95) - 1], 4),
        "sample_premium_output": json.loads(sample_prem_out.model_dump_json()),
        "sample_eligibility_output": json.loads(sample_elig_out.model_dump_json()),
    }


if __name__ == "__main__":
    report = run_benchmark(1000)
    print(json.dumps(report, indent=2))
