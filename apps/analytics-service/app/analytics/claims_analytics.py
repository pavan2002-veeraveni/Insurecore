from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
import logging
from typing import Any

from app.core.config import settings
from app.services.rules_registry import quantize_money

logger = logging.getLogger(__name__)


def _default_synthetic_records() -> list[dict[str, Any]]:
    return [
        {
            "claim_id": "syn-1",
            "claim_number": "CLM-2026-0001",
            "product_code": "AUTO_COMP_V1",
            "product_name": "Auto Shield Comprehensive",
            "status": "UNDER_REVIEW",
            "claimed_amount": Decimal("4200.00"),
            "approved_amount": None,
            "submitted_at": datetime(2026, 10, 11, 9, 0, tzinfo=timezone.utc),
            "closed_at": None,
            "created_at": datetime(2026, 10, 11, 9, 0, tzinfo=timezone.utc),
            "customer_id": "cust-1",
        },
        {
            "claim_id": "syn-2",
            "claim_number": "CLM-2026-0002",
            "product_code": "AUTO_COMP_V1",
            "product_name": "Auto Shield Comprehensive",
            "status": "APPROVED",
            "claimed_amount": Decimal("2500.00"),
            "approved_amount": Decimal("2000.00"),
            "submitted_at": datetime(2026, 9, 6, 8, 0, tzinfo=timezone.utc),
            "closed_at": datetime(2026, 9, 10, 14, 0, tzinfo=timezone.utc),
            "created_at": datetime(2026, 9, 6, 8, 0, tzinfo=timezone.utc),
            "customer_id": "cust-1",
        },
        {
            "claim_id": "syn-3",
            "claim_number": "CLM-2026-0003",
            "product_code": "AUTO_COMP_V1",
            "product_name": "Auto Shield Comprehensive",
            "status": "SETTLED",
            "claimed_amount": Decimal("1800.00"),
            "approved_amount": Decimal("1300.00"),
            "submitted_at": datetime(2026, 7, 19, 10, 0, tzinfo=timezone.utc),
            "closed_at": datetime(2026, 7, 25, 15, 30, tzinfo=timezone.utc),
            "created_at": datetime(2026, 7, 19, 10, 0, tzinfo=timezone.utc),
            "customer_id": "cust-1",
        },
        {
            "claim_id": "syn-4",
            "claim_number": "CLM-2026-0004",
            "product_code": "AUTO_COMP_V1",
            "product_name": "Auto Shield Comprehensive",
            "status": "REJECTED",
            "claimed_amount": Decimal("1900.00"),
            "approved_amount": Decimal("0.00"),
            "submitted_at": datetime(2026, 8, 13, 10, 0, tzinfo=timezone.utc),
            "closed_at": datetime(2026, 8, 16, 11, 0, tzinfo=timezone.utc),
            "created_at": datetime(2026, 8, 13, 10, 0, tzinfo=timezone.utc),
            "customer_id": "cust-1",
        },
        {
            "claim_id": "syn-5",
            "claim_number": "CLM-2026-0005",
            "product_code": "HOME_GUARD_V1",
            "product_name": "HomeGuard Property Protection",
            "status": "SETTLED",
            "claimed_amount": Decimal("18500.00"),
            "approved_amount": Decimal("17500.00"),
            "submitted_at": datetime(2026, 10, 1, 12, 0, tzinfo=timezone.utc),
            "closed_at": datetime(2026, 10, 12, 16, 0, tzinfo=timezone.utc),
            "created_at": datetime(2026, 10, 1, 12, 0, tzinfo=timezone.utc),
            "customer_id": "cust-2",
        },
    ]


def load_claim_records_from_db() -> list[dict[str, Any]] | None:
    if not settings.database_url:
        return None
    try:
        import psycopg

        clean_dsn = (
            settings.database_url
            .replace("schema=public&", "")
            .replace("&schema=public", "")
            .replace("?schema=public", "")
        )
        with psycopg.connect(clean_dsn, connect_timeout=3) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        c.id,
                        c.claim_number,
                        ip.code AS product_code,
                        ip.name AS product_name,
                        c.status,
                        c.claimed_amount,
                        c.approved_amount,
                        c.submitted_at,
                        c.closed_at,
                        c.created_at,
                        c.customer_id
                    FROM claims c
                    JOIN policies p ON p.id = c.policy_id
                    JOIN insurance_products ip ON ip.id = p.product_id
                    ORDER BY c.created_at DESC
                    """
                )
                rows = cur.fetchall()
                if not rows:
                    return []
                return [
                    {
                        "claim_id": str(r[0]),
                        "claim_number": r[1],
                        "product_code": r[2],
                        "product_name": r[3],
                        "status": r[4],
                        "claimed_amount": Decimal(str(r[5])),
                        "approved_amount": Decimal(str(r[6])) if r[6] is not None else None,
                        "submitted_at": r[7],
                        "closed_at": r[8],
                        "created_at": r[9],
                        "customer_id": str(r[10]),
                    }
                    for r in rows
                ]
    except Exception as exc:
        logger.warning("Could not query PostgreSQL for analytics, using synthetic fallback: %s", exc)
        return None


def get_claim_records(override_records: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    if override_records is not None:
        return override_records
    db_records = load_claim_records_from_db()
    if db_records is not None and len(db_records) > 0:
        return db_records
    return _default_synthetic_records()


def filter_records(
    records: list[dict[str, Any]],
    start_date: date | None = None,
    end_date: date | None = None,
    product_code: str | None = None,
) -> list[dict[str, Any]]:
    filtered: list[dict[str, Any]] = []
    for rec in records:
        rec_date = (rec.get("submitted_at") or rec["created_at"]).date()
        if start_date and rec_date < start_date:
            continue
        if end_date and rec_date > end_date:
            continue
        if product_code and rec["product_code"] != product_code:
            continue
        filtered.append(rec)
    return filtered


def compute_claims_summary(
    records: list[dict[str, Any]],
    start_date: date | None = None,
    end_date: date | None = None,
    product_code: str | None = None,
) -> dict[str, Any]:
    rows = filter_records(records, start_date, end_date, product_code)
    by_status: dict[str, int] = defaultdict(int)
    by_product: dict[str, dict[str, Any]] = {}
    by_period: dict[str, dict[str, Any]] = {}

    total_claimed = Decimal("0.00")
    total_approved = Decimal("0.00")
    approved_count = 0
    rejected_count = 0
    settled_count = 0

    for r in rows:
        status = r["status"]
        by_status[status] += 1
        claimed = Decimal(str(r["claimed_amount"]))
        total_claimed += claimed

        approved = Decimal(str(r["approved_amount"])) if r.get("approved_amount") is not None else Decimal("0.00")
        if status in {"APPROVED", "SETTLEMENT_PENDING", "SETTLEMENT_PROCESSING", "SETTLED", "APPEAL_APPROVED"}:
            approved_count += 1
            total_approved += approved
        if status in {"REJECTED", "APPEAL_REJECTED", "FINAL_DECISION"}:
            rejected_count += 1
        if status == "SETTLED":
            settled_count += 1

        p_code = r["product_code"]
        if p_code not in by_product:
            by_product[p_code] = {
                "product_code": p_code,
                "product_name": r["product_name"],
                "count": 0,
                "total_claimed": Decimal("0.00"),
                "total_approved": Decimal("0.00"),
            }
        by_product[p_code]["count"] += 1
        by_product[p_code]["total_claimed"] += claimed
        by_product[p_code]["total_approved"] += approved

        dt = r.get("submitted_at") or r["created_at"]
        period_key = dt.strftime("%Y-%m")
        if period_key not in by_period:
            by_period[period_key] = {
                "period": period_key,
                "count": 0,
                "total_claimed": Decimal("0.00"),
                "settled_amount": Decimal("0.00"),
            }
        by_period[period_key]["count"] += 1
        by_period[period_key]["total_claimed"] += claimed
        if status == "SETTLED":
            by_period[period_key]["settled_amount"] += approved

    for item in by_product.values():
        item["total_claimed"] = str(quantize_money(item["total_claimed"]))
        item["total_approved"] = str(quantize_money(item["total_approved"]))

    for item in by_period.values():
        item["total_claimed"] = str(quantize_money(item["total_claimed"]))
        item["settled_amount"] = str(quantize_money(item["settled_amount"]))

    total = len(rows)
    approval_rate = round((approved_count / total) * 100, 2) if total > 0 else 0.0
    rejection_rate = round((rejected_count / total) * 100, 2) if total > 0 else 0.0

    return {
        "advisory_only": True,
        "auto_decision_enabled": False,
        "total_claims": total,
        "total_claimed_amount": str(quantize_money(total_claimed)),
        "total_approved_amount": str(quantize_money(total_approved)),
        "approval_rate_percent": approval_rate,
        "rejection_rate_percent": rejection_rate,
        "settled_claims": settled_count,
        "claims_by_status": dict(by_status),
        "claims_by_product": sorted(by_product.values(), key=lambda x: x["count"], reverse=True),
        "claims_by_period": sorted(by_period.values(), key=lambda x: x["period"]),
    }


def compute_processing_metrics(
    records: list[dict[str, Any]],
    start_date: date | None = None,
    end_date: date | None = None,
    product_code: str | None = None,
) -> dict[str, Any]:
    rows = filter_records(records, start_date, end_date, product_code)
    now = datetime.now(timezone.utc)
    completed_hours: list[float] = []
    pending_hours: list[float] = []

    for r in rows:
        start = r.get("submitted_at") or r["created_at"]
        if start.tzinfo is None:
            start = start.replace(tzinfo=timezone.utc)
        closed = r.get("closed_at")
        if closed is not None:
            if closed.tzinfo is None:
                closed = closed.replace(tzinfo=timezone.utc)
            completed_hours.append(max(0.0, (closed - start).total_seconds() / 3600.0))
        elif r["status"] not in {"SETTLED", "REJECTED", "FINAL_DECISION"}:
            pending_hours.append(max(0.0, (now - start).total_seconds() / 3600.0))

    avg_proc = round(sum(completed_hours) / len(completed_hours), 2) if completed_hours else 0.0
    avg_pend = round(sum(pending_hours) / len(pending_hours), 2) if pending_hours else 0.0

    return {
        "advisory_only": True,
        "completed_claims_count": len(completed_hours),
        "pending_claims_count": len(pending_hours),
        "average_processing_hours": avg_proc,
        "average_pending_hours": avg_pend,
        "max_pending_hours": round(max(pending_hours), 2) if pending_hours else 0.0,
    }


def compute_anomaly_indicators(
    records: list[dict[str, Any]],
    start_date: date | None = None,
    end_date: date | None = None,
    product_code: str | None = None,
) -> dict[str, Any]:
    rows = filter_records(records, start_date, end_date, product_code)
    if not rows:
        return {"advisory_only": True, "auto_decision_enabled": False, "anomalies": [], "risk_summary": {"high_risk_count": 0}}

    amounts = [float(r["claimed_amount"]) for r in rows]
    avg_amount = sum(amounts) / len(amounts)
    customer_counts: dict[str, int] = defaultdict(int)
    for r in rows:
        customer_counts[r["customer_id"]] += 1

    anomalies: list[dict[str, Any]] = []
    for r in rows:
        amt = float(r["claimed_amount"])
        reasons: list[str] = []
        severity = "LOW"

        if avg_amount > 0 and amt >= max(avg_amount * 2.0, 10000.0):
            reasons.append("HIGH_CLAIM_AMOUNT_OUTLIER")
            severity = "HIGH"

        if customer_counts[r["customer_id"]] >= 3:
            reasons.append("FREQUENT_CLAIMANT_VELOCITY")
            if severity != "HIGH":
                severity = "MEDIUM"

        if reasons:
            anomalies.append(
                {
                    "claim_number": r["claim_number"],
                    "product_code": r["product_code"],
                    "claimed_amount": str(quantize_money(Decimal(str(r["claimed_amount"])))),
                    "severity": severity,
                    "indicator_codes": reasons,
                    "requires_human_investigation": True,
                }
            )

    return {
        "advisory_only": True,
        "auto_decision_enabled": False,
        "notice": "Anomaly indicators are advisory signals only and never make automatic claim or underwriting decisions.",
        "anomalies": anomalies,
        "risk_summary": {
            "total_evaluated": len(rows),
            "flagged_count": len(anomalies),
            "high_risk_count": sum(1 for a in anomalies if a["severity"] == "HIGH"),
        },
    }
