# InsureCore – Testing Strategy & Incident Simulation

## 1. Test Pyramid

1. **Python Unit & API Tests (`apps/analytics-service/app/tests/`)**
   - Tooling: `pytest` + `httpx` (`TestClient`)
   - Scope: `Decimal` precision, rule versioning reproducibility, boundary values, date/coverage eligibility, invalid inputs, claim payout calculation, claims analytics & anomaly indicators.
2. **Backend API, Integration, Security & Concurrency Tests (`apps/backend/tests/`)**
   - Tooling: `vitest` + `supertest` against real PostgreSQL
   - Scope: Auth & refresh token reuse revocation, RBAC + IDOR protection, quote -> underwriting -> policy issuance, endorsements, renewals, claims state machine, evidence upload/signed URL authorization, appeals, settlement & payment webhook idempotency, audit log immutability.
3. **Frontend Component & Portal Tests (`apps/frontend/tests/`)**
   - Tooling: `vitest` + `@testing-library/react`
   - Scope: Login/register forms, validation errors, quote wizard, claim submission, evidence upload UI, role-based navigation, dashboard states (loading/empty/error).
4. **End-to-End Tests (`apps/frontend/tests/e2e/`)**
   - Tooling: Playwright
   - Scope: Complete multi-role user journeys (registration, quote, underwriting, policy issuance, claim submission, evidence upload, claims officer review, appeal, settlement & payment confirmation).

## 2. Mandatory Failure-Path & Incident Simulation Tests (Assessment 15)

| Incident Scenario | Root Cause Simulated / Guarded | Regression Test Coverage |
|---|---|---|
| 1. Duplicate Settlement | Concurrent/retried settlement initiation or double payment request | `SELECT ... FOR UPDATE` + unique `settlements.claim_id` + `idempotency_keys` verified via concurrent `Promise.all` test |
| 2. Incorrect Premium | Float rounding or stale rule lookup | `Decimal` engine + `ruleVersion` snapshot stored in `quotes` & `quote_versions`; verified reproducible |
| 3. Missing Evidence | Claim moved to approval without required documentation | Completeness validator blocks `SUBMITTED -> UNDER_REVIEW` or `APPROVED` when mandatory evidence is missing |
| 4. Unauthorized Document Access | Policyholder B requesting Policyholder A's document or forged signed URL | Resource ownership check + HMAC signature verification returns `403`/`401` and logs audit event |
| 5. Failed Claim Workflow | Invalid state transition or failed payment webhook | State machine rejects invalid jumps (`409`/`422`); failed payment leaves claim recoverable in `SETTLEMENT_PENDING` |

## 3. Running All Tests

```bash
# Python Analytics & Rating Service
cd apps/analytics-service && python -m pytest -v --cov=app --cov-report=term-missing
cd apps/analytics-service && python benchmark.py

# Backend API & Integration Suite
npm run test:backend

# Frontend Unit & Component Suite
npm run test:frontend

# Playwright E2E Suite
npm run test:e2e
```

## 4. Verified Python Benchmark & Backup/Restore Evidence

- **Rating & Eligibility Benchmark (`apps/analytics-service/benchmark.py`)**: `1,000` paired `Decimal` calculations completed in `0.0458s` (`21,833.2 ops/sec`, `p50: 0.0411 ms`, `p95: 0.0565 ms`).
- **PostgreSQL 18 Backup/Restore Drill**: `pg_dump` custom-format archive restored cleanly into `insurecore_restore_verify` with verified table counts (`users: 7`, `insurance_products: 4`, `policies: 3`, `claims: 5`, `settlements: 1`, `audit_logs: 1`).
