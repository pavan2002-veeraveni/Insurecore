from decimal import Decimal
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_and_ready():
    res_health = client.get("/health")
    assert res_health.status_code == 200
    assert res_health.json()["status"] == "ok"

    res_ready = client.get("/ready")
    assert res_ready.status_code == 200
    assert res_ready.json()["status"] == "ready"


def test_premium_calculation_decimal_precision_and_reproducibility():
    payload = {
        "product_code": "AUTO_COMP_V1",
        "base_premium": "420.00",
        "deductible": "500.00",
        "min_deductible": "250.00",
        "max_deductible": "2500.00",
        "term_months": 12,
        "rule_version": "v1.1.0",
        "coverages": [
            {
                "code": "AUTO_COLLISION",
                "name": "Auto Collision",
                "base_rate": "280.00",
                "limit_amount": "50000.00",
            },
            {
                "code": "AUTO_LIABILITY",
                "name": "Auto Liability",
                "base_rate": "220.00",
                "limit_amount": "100000.00",
            },
        ],
        "risk_profile": {
            "age": 34,
            "region": "US-EAST",
            "prior_claims_count": 0,
            "asset_value": "35000.00",
            "risk_tier": "STANDARD",
        },
    }

    r1 = client.post("/api/v1/premium/calculate", json=payload)
    r2 = client.post("/api/v1/premium/calculate", json=payload)
    assert r1.status_code == 200
    assert r1.json() == r2.json()

    body = r1.json()
    assert body["rule_version"] == "v1.1.0"
    assert Decimal(body["base_premium"]) == Decimal("420.00")
    assert Decimal(body["coverage_premium"]) == Decimal("500.00")
    # Excess asset = 10,000 => +15.00; Deductible 500 * 0.07 = -35.00 => net -20.00
    assert Decimal(body["adjustments_total"]) == Decimal("-20.00")
    assert Decimal(body["total_premium"]) == Decimal("900.00")


def test_premium_rule_version_differences():
    base_payload = {
        "product_code": "AUTO_COMP_V1",
        "base_premium": "420.00",
        "deductible": "500.00",
        "min_deductible": "250.00",
        "max_deductible": "2500.00",
        "term_months": 12,
        "coverages": [
            {"code": "AUTO_COLLISION", "name": "Collision", "base_rate": "280.00", "limit_amount": "50000.00"}
        ],
        "risk_profile": {"age": 30, "region": "US-EAST", "prior_claims_count": 1, "asset_value": "25000.00", "risk_tier": "LOW"},
    }
    v10 = client.post("/api/v1/premium/calculate", json={**base_payload, "rule_version": "v1.0.0"}).json()
    v11 = client.post("/api/v1/premium/calculate", json={**base_payload, "rule_version": "v1.1.0"}).json()
    assert v10["rule_version"] == "v1.0.0"
    assert v11["rule_version"] == "v1.1.0"
    assert Decimal(v10["total_premium"]) != Decimal(v11["total_premium"])


def test_premium_boundary_and_invalid_inputs():
    # Deductible outside product bounds
    out_of_bounds = {
        "product_code": "AUTO_COMP_V1",
        "base_premium": "420.00",
        "deductible": "100.00",
        "min_deductible": "250.00",
        "max_deductible": "2500.00",
        "term_months": 12,
        "rule_version": "v1.1.0",
        "coverages": [{"code": "AUTO_COLLISION", "name": "Collision", "base_rate": "280.00", "limit_amount": "50000.00"}],
    }
    res = client.post("/api/v1/premium/calculate", json=out_of_bounds)
    assert res.status_code == 422

    # Invalid negative deductible / empty coverages
    invalid = {
        "product_code": "AUTO_COMP_V1",
        "base_premium": "-10.00",
        "deductible": "-5.00",
        "coverages": [],
    }
    res2 = client.post("/api/v1/premium/calculate", json=invalid)
    assert res2.status_code == 422


def test_eligibility_date_and_exclusion_boundaries():
    expired_payload = {
        "product_code": "AUTO_COMP_V1",
        "policy_status": "EXPIRED",
        "effective_date": "2025-01-01T00:00:00Z",
        "expiration_date": "2025-12-31T23:59:59Z",
        "check_date": "2026-02-01T00:00:00Z",
        "requested_coverage_code": "AUTO_COLLISION",
        "active_coverages": ["AUTO_COLLISION"],
        "exclusions": ["EXCL_RACING"],
    }
    res = client.post("/api/v1/eligibility/check", json=expired_payload)
    assert res.status_code == 200
    data = res.json()
    assert data["eligible"] is False
    assert "POLICY_EXPIRED" in data["reason_codes"]
    assert "POLICY_NOT_ACTIVE" in data["reason_codes"]

    # Excluded peril
    excluded_payload = {
        "product_code": "AUTO_COMP_V1",
        "policy_status": "ACTIVE",
        "effective_date": "2026-01-01T00:00:00Z",
        "expiration_date": "2027-01-01T00:00:00Z",
        "check_date": "2026-06-01T00:00:00Z",
        "requested_coverage_code": "AUTO_COLLISION",
        "active_coverages": ["AUTO_COLLISION"],
        "exclusions": ["EXCL_RACING"],
        "incident_exclusion_code": "EXCL_RACING",
    }
    res2 = client.post("/api/v1/eligibility/check", json=excluded_payload)
    assert res2.status_code == 200
    assert res2.json()["eligible"] is False
    assert "EXCLUDED_PERIL" in res2.json()["reason_codes"]


def test_claim_calculation_limits_and_no_auto_approval():
    payload = {
        "claim_type": "AUTO_COLLISION",
        "claimed_amount": "60000.00",
        "coverage_limit": "50000.00",
        "deductible": "500.00",
        "policy_status": "ACTIVE",
        "effective_date": "2026-01-01T00:00:00Z",
        "expiration_date": "2027-01-01T00:00:00Z",
        "incident_date": "2026-06-01T00:00:00Z",
        "coverage_present": True,
        "excluded": False,
    }
    res = client.post("/api/v1/claims/calculate", json=payload)
    assert res.status_code == 200
    data = res.json()
    # 60,000 - 500 = 59,500 -> capped at 50,000 coverage limit
    assert Decimal(data["potential_settlement_amount"]) == Decimal("50000.00")
    assert data["auto_approved"] is False
    assert data["requires_human_review"] is True
    assert "CAPPED_AT_COVERAGE_LIMIT" in data["reason_codes"]


def test_analytics_endpoints_advisory_only():
    claims_res = client.get("/api/v1/analytics/claims")
    assert claims_res.status_code == 200
    summary = claims_res.json()
    assert summary["advisory_only"] is True
    assert summary["auto_decision_enabled"] is False
    assert summary["total_claims"] >= 1

    proc_res = client.get("/api/v1/analytics/processing-time")
    assert proc_res.status_code == 200
    assert proc_res.json()["advisory_only"] is True

    anom_res = client.get("/api/v1/analytics/anomalies")
    assert anom_res.status_code == 200
    anom = anom_res.json()
    assert anom["advisory_only"] is True
    assert anom["auto_decision_enabled"] is False
    assert anom["risk_summary"]["flagged_count"] >= 1

    rules_res = client.get("/api/v1/rules/versions")
    assert rules_res.status_code == 200
    assert len(rules_res.json()["versions"]) >= 2
