# InsureCore – End-to-End Integration Audit Report

**Audit Target**:
- Local/CI Stack: PostgreSQL 18 + Express Backend + FastAPI Analytics + Next.js Frontend
- Live Production Deployment: `https://insurecore-nu.vercel.app` (Vercel Services + Neon Postgres)

## 10-Point Integration Verification Matrix

| # | Audit Check | InsureCore Domain Mapping | Outcome | Observed Evidence |
|---|---|---|---|---|
| 1 | **Frontend-to-backend connectivity** | Next.js App Router (`/`, `/products`, `/login`, portals) -> Express `/api/v1/*` | **PASS** | `GET /` returned `200`; `GET /api/v1/products` returned `200` (4 products); Playwright E2E (`3/3`) verified live login, policies, claims, and underwriter UI against `https://insurecore-nu.vercel.app` |
| 2 | **Backend-to-PostgreSQL connectivity** | Express Prisma ORM -> PostgreSQL 18 (local) & Neon Postgres (`neondb`) | **PASS** | `prisma migrate deploy` and `prisma/seed.ts` succeeded on both local PostgreSQL 18 and Neon `neondb`; live `POST /api/v1/quotes` & `POST /api/v1/policies/issue` persisted records |
| 3 | **Backend-to-Redis connectivity** | Express BullMQ (`jobQueues.ts`) & `worker.ts` -> Redis 7 | **PARTIAL (Env-dependent)** | Redis 7 service + BullMQ verified in CI `services.redis` and `docker-compose.yml`; in Vercel serverless production, no paid Upstash Redis add-on is provisioned so `redis.ts` cleanly degrades (`null`) without crashing |
| 4 | **Express-to-FastAPI communication** | Express `analyticsClient` -> FastAPI (`/api/v1/premium/calculate`, `/eligibility/check`, `/claims/calculate`, `/analytics/*`) | **PASS** | Verified locally (`npm run test:backend` 7/7) and live on Vercel via private Service Binding (`ANALYTICS_SERVICE_URL`): live `POST /api/v1/quotes` returned `201` (`QT-2026-34949`, `totalPremium: "900"`) and `GET /api/v1/analytics/claims` returned `200` (`advisory_only: true`) |
| 5 | **Authentication and authorization** | `bcryptjs` + JWT + refresh token rotation/reuse revocation + 6 RBAC roles | **PASS** | Live login succeeded (`200`) for all 6 roles; `/auth/refresh` returned `200`; token-reuse family revocation verified in `api.integration.test.ts` |
| 6 | **Transactional policy/quote reservation** *(Domain equiv. of inventory reservation)* | `quotes -> underwriting_applications -> policies.issue` ACID transaction + `SELECT ... FOR UPDATE` on claim approval & settlement | **PASS** | Live quote `QT-2026-34949` -> underwriting approve -> policy issuance `POL-2026-113328` (`201`); concurrent claim approvals & concurrent settlement initiations in `api.integration.test.ts` strictly returned `[200, 409]` and `[201, 409]` |
| 7 | **Payment webhook idempotency** | `POST /api/v1/integrations/webhooks/payment` HMAC-SHA256 + `payment_webhooks.providerEventId` unique check | **PASS** | Invalid signature rejected (`401`) on both local and live Vercel; valid signed webhook processed (`200`) and duplicate `eventId` returned `{ duplicate: true }` |
| 8 | **Settlement / payout idempotency** *(Domain equiv. of refund idempotency)* | `POST /api/v1/settlements` + `POST /api/v1/settlements/:id/process` with `Idempotency-Key` + unique `settlements.claim_id` | **PASS** | Duplicate payment request with new `Idempotency-Key` on completed settlement blocked (`409 DUPLICATE_SETTLEMENT_PAYOUT`); failed payment left claim recoverable in `SETTLEMENT_PENDING` |
| 9 | **Customer & Agent data isolation** *(Domain equiv. of seller data isolation)* | Resource ownership checks on `Customer`, `Quote`, `Policy`, `Claim`, `ClaimEvidence`, `Settlement` | **PASS** | Live on Vercel: Policyholder 1 reading Policyholder 2 policy -> `403`; Agent reading unassigned customer 2 -> `403`; Policyholder reading `/audit-logs` -> `403` |
| 10 | **Policyholder quote-to-policy & claim tracking** *(Domain equiv. of checkout & order tracking)* | Quote wizard -> underwriting -> policy issuance -> endorsements/renewals -> claim submission -> evidence -> appeal -> settlement | **PASS** | Verified end-to-end in `api.integration.test.ts` (7/7), Playwright E2E (3/3), and live Vercel production probe |

## Identified Gaps & Remediations Applied During Audit

1. **Gap Found**: Claims Officer workbench (`apps/frontend/app/claims-officer/page.tsx`) lacked UI controls for recording specialist assessments (`POST /claims/:id/assess`) and deciding appeals (`POST /claims/:id/appeals/:appealId/decisions`), and Admin dashboard (`apps/frontend/app/admin/page.tsx`) lacked UI controls for creating/toggling products and toggling user active status.
   - **Remediation**: Implemented KPI summary cards, assessment form, and appeal decision controls in `claims-officer/page.tsx`, added `appeals`/`assessments` projections in `claims.service.ts`, and added Product Management & User Governance tables in `admin/page.tsx`.
2. **Gap Found**: Backend test suite did not yet cover `POST /claims/:id/assign`, `POST /claims/:id/assess`, `PATCH /policies/:id/endorsements/:endorsementId`, `POST /payments/reconcile`, and Agent customer isolation.
   - **Remediation**: Added test case #7 in `apps/backend/tests/api.integration.test.ts` and verified 7/7 tests passing against PostgreSQL 18 + FastAPI.
3. **Remaining Environment Limitations (Disclosed)**:
   - On Vercel serverless, Redis/BullMQ is disabled unless an Upstash Redis plan is attached; background jobs (`jobQueues.ts`) gracefully record `RECORDED_NO_REDIS` in `background_job_records`.
   - Evidence uploads on Vercel serverless use `/tmp/insurecore-uploads` (ephemeral across cold starts) unless `STORAGE_PROVIDER_MODE=s3` / Vercel Blob credentials are configured.
