# InsureCore — Complete Project Guide & Technical Reference

**InsureCore** is a full-stack **Digital Insurance Policy, Underwriting & Claims Management Platform** built as a modular monorepo with a Next.js App Router frontend, an Express/TypeScript transactional core backend, a PostgreSQL relational database managed via Prisma ORM, a Redis/BullMQ background worker, and a Python FastAPI `Decimal` rating and advisory claims analytics service.

All customer, policy, claim, identity, notification, and payment workflows operate exclusively on **synthetic data** and **clearly labeled sandbox/mock integration adapters**.

- **GitHub Repository**: `https://github.com/pavan2002-veeraveni/Insurecore`
- **Live Production App (Vercel Services + Neon Postgres)**: `https://insurecore-nu.vercel.app`
- **Live API Base URL**: `https://insurecore-nu.vercel.app/api/v1`
- **API Documentation (Swagger UI)**: `/api/docs` (Express) and `/docs` (FastAPI)
- **Postman Collection**: [InsureCore.postman_collection.json](file:///c:/Users/chinn/Downloads/insurecore/postman/InsureCore.postman_collection.json)

---

## 1. User Roles & Synthetic Demo Accounts

InsureCore enforces both **Role-Based Access Control (RBAC)** and **record-level ownership** across six user roles. All seeded synthetic accounts share the demonstration password `InsureCore!2026`:

| Role | Synthetic Email | Core Capabilities |
|---|---|---|
| **Policyholder** | `policyholder@insurecore.test` (and `policyholder2@insurecore.test` for isolation verification) | Browse products/exclusions, generate & compare quotes, submit for underwriting, issue approved policies, view policy documents, request endorsements & renewals, submit claims, upload evidence, appeal rejected claims, view settlements. |
| **Insurance Agent** | `agent@insurecore.test` | Register & manage assigned customers, run mock KYC verification, create quotes for assigned customers, track assigned policy renewals. |
| **Underwriter** | `underwriter@insurecore.test` | Review underwriting queue, inspect risk scores & FastAPI breakdowns, record `APPROVED` / `REJECTED` / `INFO_REQUESTED` decisions, approve/reject pending policy endorsements. |
| **Claims Officer** | `claims@insurecore.test` | Manage claims workbench, validate & assign claims, record specialist assessments, request supporting evidence, approve/reject claims, review appeals, initiate settlements. |
| **Finance Officer** | `finance@insurecore.test` | Review settlement queue, execute idempotent sandbox payouts (including simulated failure recovery), inspect payment ledger, reconcile transactions. |
| **Administrator** | `admin@insurecore.test` | View executive charts & advisory anomaly reports, manage insurance products & coverage definitions, govern user roles/status, inspect immutable audit logs. |

---

## 2. Technology Stack & Repository Structure

```text
insurecore/
├── apps/
│   ├── frontend/                 # Next.js 15 App Router, React 19, TypeScript, Tailwind CSS,
│   │                             # TanStack Query v5, React Hook Form, Zod, Recharts, Lucide React
│   ├── backend/                  # Express.js, TypeScript, Prisma ORM, PostgreSQL, BullMQ/Redis,
│   │                             # JWT + refresh token rotation, Swagger UI, Vitest + Supertest
│   └── analytics-service/        # Python 3, FastAPI, Pydantic v2, Decimal arithmetic, pytest + HTTPX
├── packages/
│   ├── shared-types/             # Role enums, claim/appeal state machine & transition rules, DTOs
│   ├── validation/               # Shared Zod schemas for frontend forms & backend validators
│   └── api-contracts/            # Canonical /api/v1 endpoint route constants
├── infrastructure/
│   ├── nginx/                    # Local reverse proxy (nginx.conf) & TLS prod template (nginx.prod.conf)
│   └── scripts/                  # PostgreSQL backup (backup-db.sh) & restore drill (restore-drill.sh)
├── docs/                         # Architecture, DB, API, security, testing, audit & assessment docs
│   ├── diagrams/                 # architecture.mmd, er-diagram.mmd, claims-state-machine.mmd
│   └── screenshots/              # Captured Playwright UI verification screenshots
├── postman/                      # InsureCore.postman_collection.json
├── .github/workflows/            # ci.yml, security.yml, deploy.yml
├── docker-compose.yml            # 7-container local/production-like stack
├── vercel.json                   # Vercel Services deployment (frontend, backend, analytics)
└── CODEOWNERS                    # Change governance for migrations, rating rules, security & CI
```

---

## 3. High-Level System Architecture

InsureCore separates presentation, transactional business state, quantitative rating/analytics, and asynchronous jobs across dedicated boundaries:

```mermaid
flowchart LR
    Browser["Web Browser / API Client"] --> Edge["Nginx (:8080) or Vercel Edge"]
    Edge -->|"/* (UI Routes)"| FE["Next.js Frontend :3000"]
    Edge -->|"/api/v1/*, /api/docs"| BE["Express Core API :4000"]
    FE -->|"REST JSON + Bearer JWT"| BE
    BE -->|"Internal HTTP / Service Binding"| PY["FastAPI Rating & Analytics :8000"]
    BE -->|"Prisma ORM (ACID + FOR UPDATE)"| PG[("PostgreSQL 16/18 / Neon")]
    BE -->|"BullMQ Queue"| RD[("Redis 7")]
    WK["BullMQ Worker"] -->|"Async Jobs & Retries"| RD
    WK -->|"Job Status"| PG
    BE -->|"Sandbox Adapters"| EXT["Payment / Storage / Mock KYC / Notify"]
```

### Service Ownership Boundaries
- **Next.js Frontend (`apps/frontend`)**: Presentation, multi-step quote/claim wizards, role dashboards, client-side Zod UX validation. Holds no database credentials and never enforces authoritative security or pricing rules.
- **Express Core Backend (`apps/backend`)**: System coordinator following `Route -> Middleware (Auth, RBAC, Zod Validation, Rate Limit) -> Controller/Service -> Prisma`. Owns PostgreSQL mutations, JWT/session lifecycle, resource ownership checks, claims state machine transitions, idempotency keys, and immutable audit logging.
- **FastAPI Analytics & Rating Service (`apps/analytics-service`)**: Stateless Python service owning `Decimal`-precision premium formulas, rule versions (`v1.0.0`, `v1.1.0`), eligibility validation, claim payout capping, and advisory claims analytics. **Never auto-approves underwriting applications or claims.**
- **BullMQ Worker (`apps/backend/src/jobs/worker.ts`)**: Processes asynchronous email/SMS notifications and renewal reminders with exponential backoff and status tracking in `background_job_records`.

---

## 4. Database Design & Concurrency Controls

PostgreSQL is the single authoritative system of record modeled in [schema.prisma](file:///c:/Users/chinn/Downloads/insurecore/apps/backend/prisma/schema.prisma) (38 normalized tables) and [migration.sql](file:///c:/Users/chinn/Downloads/insurecore/apps/backend/prisma/migrations/20261204000000_init/migration.sql).

### Key Data Domains
1. **Identity & RBAC**: `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `login_sessions`, `refresh_tokens`
2. **Customers & Agents**: `customers`, `customer_addresses`, `customer_contacts`, `agents`, `agent_customer_assignments`
3. **Products & Rules**: `insurance_products`, `product_versions`, `coverages`, `product_coverages`, `exclusions`, `eligibility_rules`, `premium_rules`, `premium_rule_versions`
4. **Quotes & Underwriting**: `quotes`, `quote_items`, `quote_versions`, `underwriting_applications`, `underwriting_reviews`, `underwriting_decisions`
5. **Policies**: `policies`, `insured_parties`, `policy_coverages`, `policy_documents`, `endorsements`, `renewals`, `policy_status_history`
6. **Claims**: `claims`, `claim_items`, `claim_evidence`, `claim_assignments`, `claim_assessments`, `claim_decisions`, `claim_appeals`, `claim_status_history`
7. **Settlements & Payments**: `settlements`, `payments`, `payment_transactions`, `payment_webhooks`, `payment_reconciliation`
8. **System & Governance**: `audit_logs`, `notifications`, `notification_templates`, `integration_events`, `webhook_events`, `idempotency_keys`, `background_job_records`

### Critical Integrity & Concurrency Guards
- **Monetary Precision**: Every premium, deductible, limit, claimed amount, assessment, settlement, and payment uses PostgreSQL `DECIMAL(14, 2)` (and `DECIMAL(6, 4)` for commission rates) — zero floating-point math.
- **Concurrent Approval Prevention**: Claim decisions execute inside `prisma.$transaction` after acquiring a PostgreSQL row lock (`SELECT id, status FROM claims WHERE id = ... FOR UPDATE`), ensuring two simultaneous approvals yield `[200, 409]`.
- **Duplicate Claim & Settlement Prevention**:
  - `claims.submission_hash` (`@unique` SHA-256 of `policyId + claimType + incidentDay`) prevents duplicate claims.
  - `settlements.claim_id` (`@unique`) + `FOR UPDATE` row lock guarantees at most one settlement per claim.
  - `idempotency_keys` (`@@unique([scope, key])`), `payments.idempotency_key` (`@unique`), and `payment_webhooks.provider_event_id` (`@unique`) prevent double payouts and duplicate webhook processing.
- **Immutable Audit Trail**: Critical business and security events append to `audit_logs`; no API endpoints exist to update or delete audit entries.

---

## 5. Core End-to-End Business Workflows

### 5.1 Authentication & Token Rotation
1. Passwords are hashed with `bcryptjs` (`BCRYPT_ROUNDS`).
2. `POST /api/v1/auth/login` creates a `login_sessions` record and SHA-256 hashed `refresh_tokens` family record, returning a 15-minute JWT access token + 7-day refresh token.
3. `POST /api/v1/auth/refresh` rotates the refresh token (`revokedAt`, `replacedById`). Replaying any already-revoked token triggers **automatic family revocation**, invalidating all tokens in that family and writing a `SECURITY_TOKEN_REUSE_DETECTED` audit record.

### 5.2 Quote → Underwriting → Policy Issuance → Endorsement & Renewal
1. **Quote (`POST /api/v1/quotes`)**: Express loads product/coverages from PostgreSQL and calls FastAPI `POST /api/v1/premium/calculate` and `POST /api/v1/eligibility/check`, persisting `Quote`, `QuoteItem[]`, `QuoteVersion`, `ruleVersion`, and the full `Decimal` calculation breakdown.
2. **Underwriting (`POST /api/v1/quotes/:id/submit` & `POST /api/v1/underwriting/applications/:id/decisions`)**: Creates an `UnderwritingApplication` with computed risk score; an `UNDERWRITER` records `APPROVED`, `REJECTED`, or `INFO_REQUESTED` with mandatory reason.
3. **Policy Issuance (`POST /api/v1/policies/issue`)**: Atomic transaction creates `Policy`, `InsuredParty`, `PolicyCoverage[]`, `PolicyDocument` metadata, `PolicyStatusHistory`, updates `Quote` to `ISSUED`, and records `AuditLog`.
4. **Endorsements & Renewals**: Policyholders/Agents request endorsements (`POST /api/v1/policies/:id/endorsements`) reviewed by Underwriters (`GET /api/v1/policies/endorsements/pending` -> `PATCH /api/v1/policies/:id/endorsements/:endorsementId`), and renew policies (`POST /api/v1/policies/:id/renewals`).

### 5.3 Claims, Evidence, Appeals & Settlements State Machine
Allowed transitions are strictly enforced on the backend via `ALLOWED_CLAIM_TRANSITIONS`:
- **Claim Lifecycle**: `DRAFT -> SUBMITTED -> VALIDATING -> UNDER_REVIEW <-> ASSESSMENT_REQUIRED / AWAITING_EVIDENCE -> APPROVED / REJECTED -> SETTLEMENT_PENDING <-> SETTLEMENT_PROCESSING -> SETTLED`
- **Appeal Lifecycle**: `REJECTED -> APPEAL_SUBMITTED -> APPEAL_UNDER_REVIEW -> APPEAL_APPROVED / APPEAL_REJECTED -> (SETTLEMENT_PENDING or FINAL_DECISION)`
- **Evidence Completeness Guard**: Approving a claim without at least one uploaded `ClaimEvidence` file is blocked with `422 MISSING_REQUIRED_EVIDENCE`.
- **Secure Evidence Access**: Uploads check MIME allowlist (`PDF`, `PNG`, `JPEG`, `WEBP`), max file size, and binary magic bytes; downloads require a time-limited HMAC-SHA256 signed URL issued only after resource-level ownership verification.

---

## 6. Python FastAPI Rating & Analytics Service

Located in `apps/analytics-service/`:
- **Endpoints**:
  - `POST /api/v1/premium/calculate`: `Decimal` (`ROUND_HALF_UP`) calculation supporting versioned rules (`v1.0.0`, `v1.1.0`), term scaling, risk tier, region, prior claim surcharges, asset exposure, and capped deductible credits.
  - `POST /api/v1/eligibility/check`: Validates policy `ACTIVE` status, effective/expiration dates, included coverages, exclusions, applicant age, prior claims, region, and deductible bounds.
  - `POST /api/v1/claims/calculate`: Computes `(claimed_amount - deductible)` capped at `coverage_limit`, always returning `auto_approved=False` and `requires_human_review=True`.
  - `GET /api/v1/rules/versions`: Lists available rule versions.
  - `GET /api/v1/analytics/claims`, `/processing-time`, `/anomalies`, `/reports`: Queries PostgreSQL via `psycopg` (with synthetic fallback) and returns `advisory_only: true`, `auto_decision_enabled: false`.
  - `GET /health` & `GET /ready`.
- **Measured Performance (`apps/analytics-service/benchmark.py`)**: `1,000` paired premium + eligibility calculations executed in **`0.0458s`** (**`21,833.2 ops/sec`**, `p50: 0.0411 ms`, `p95: 0.0565 ms`).

---

## 7. Security & Sandbox Integration Boundaries

- **Access Control**: All protected routes enforce JWT signature + active `login_sessions` verification, RBAC role checks, and record-level ownership (`Policyholder` scoped to own `customerId`; `Agent` scoped to assigned customers via `agent_customer_assignments`).
- **Transport & Input Security**: Helmet HTTP headers, strict CORS allowlisting, auth & API rate limiting, Zod validation (`@insurecore/validation`), parameterized Prisma queries, and secret exclusion (`.env` gitignored; `.env.example` contains placeholders only).
- **Sandbox / Mock Adapters** (`apps/backend/src/modules/integrations/sandbox.adapters.ts`):
  - **Payment Gateway Sandbox**: Simulates disbursement success/failure and signs/verifies HMAC-SHA256 webhooks (`X-InsureCore-Signature`). Never processes real money.
  - **Object Storage Adapter**: Local disk storage (`./storage/uploads` locally/Docker; `/tmp/insurecore-uploads` on Vercel serverless) with HMAC signed URLs; S3/Vercel Blob env config ready for durable cloud object storage.
  - **Identity Verification Mock**: Explicitly returns `{ verified: true, isMockAdapter: true }` logged in `integration_events`.
  - **Email & SMS Sandbox**: Records simulated delivery events in `integration_events` and in-app `notifications`.

---

## 8. Infrastructure, CI/CD & Cloud Deployment

1. **Docker Compose (`docker-compose.yml`)**: Orchestrates `postgres` (PostgreSQL 16), `redis` (Redis 7), `analytics-service` (FastAPI), `backend` (Express), `worker` (BullMQ), `frontend` (Next.js standalone), and `nginx` (`:8080`) with healthchecks, persistent volumes, and internal bridge networking.
2. **GitHub Actions (`.github/workflows/`)**:
   - `ci.yml`: Runs Node/TS typecheck, Prisma migrate & seed against PostgreSQL 16 + Redis 7 services, FastAPI background server, backend Vitest+Supertest, frontend Vitest+RTL, Python `pytest --cov=app`, and `docker compose build`.
   - `security.yml`: Runs `npm audit`, `pip-audit`, and checks that `.env` is never tracked in Git.
   - `deploy.yml`: Triggers on `v*.*.*` release tags / manual dispatch for staging smoke checks and approval-gated production rollout.
3. **Vercel Production (`vercel.json`)**: Uses **Vercel Services** (Beta) to deploy `frontend` (Next.js), `backend` (Express), and `analytics` (FastAPI with private Service Binding `ANALYTICS_SERVICE_URL`) behind `https://insurecore-nu.vercel.app`, backed by **Neon Postgres (`insurecore-db`)**.
4. **Backup & Restore**: [backup-db.sh](file:///c:/Users/chinn/Downloads/insurecore/infrastructure/scripts/backup-db.sh) and [restore-drill.sh](file:///c:/Users/chinn/Downloads/insurecore/infrastructure/scripts/restore-drill.sh) automate compressed `pg_dump` backups and `pg_restore` table-count verification.

---

## 9. Verification Summary & Incident Regression Coverage

| Verification Suite | Scope | Verified Result |
|---|---|---|
| **Python (`pytest --cov=app`)** | `Decimal` precision, rule versions, date/exclusion boundaries, claim caps, advisory analytics | **7 passed** (`90%` statement coverage) |
| **Python Benchmark (`benchmark.py`)** | 1,000 paired rating + eligibility evaluations | **21,833.2 ops/sec** (`0.0458s` total) |
| **Backend (`vitest` + `supertest`)** | Auth/refresh reuse revocation, RBAC & IDOR, full quote-to-renewal flow, expired/duplicate claims, invalid evidence, signed URLs, 5 Assessment 15 incident regressions, concurrent approval & settlement locks, HMAC webhooks, appeals, assessments, reconciliation | **7 passed** against PostgreSQL 18 + FastAPI |
| **Frontend (`vitest` + RTL)** | UI primitives, login validation, synthetic role autofill | **3 passed** |
| **Playwright E2E (`chromium`)** | 6 multi-role UI journeys against live `https://insurecore-nu.vercel.app` + screenshots | **6 passed** (`1.2m`) |
| **TypeScript & Build** | `npm run typecheck` & `npm run build` (packages, backend, 25 Next.js routes) | **Exit code 0** |
| **Backup & Restore Drill** | PostgreSQL 18 `pg_dump` -> `pg_restore` into `insurecore_restore_verify` | **Passed** (all table counts verified) |
| **GitHub Actions CI/CD** | `InsureCore CI` & `InsureCore Security & Governance Checks` | **Completed Success** |

All 5 Assessment 15 incidents (**duplicate settlement**, **incorrect premium**, **missing evidence approval**, **unauthorized document access**, **failed claim workflow**) are documented in [TESTING.md](file:///c:/Users/chinn/Downloads/insurecore/docs/TESTING.md) and covered by automated regression tests. Detailed scorecards and audit findings are in [INTEGRATION_AUDIT_REPORT.md](file:///c:/Users/chinn/Downloads/insurecore/docs/INTEGRATION_AUDIT_REPORT.md) and [FINAL_ASSESSMENT_REPORT.md](file:///c:/Users/chinn/Downloads/insurecore/docs/FINAL_ASSESSMENT_REPORT.md) (**1,408 / 1,500 — 93.9%**).

---

## 10. Quick-Start Commands & Known Limitations

### Local Docker Compose Startup
```bash
cp .env.example .env
docker compose up --build
docker compose exec backend npx tsx prisma/seed.ts
```

### Local Direct Development
```bash
npm install
npm run build:packages
npm run db:generate --workspace=@insurecore/backend
npm run db:migrate --workspace=@insurecore/backend
npm run db:seed --workspace=@insurecore/backend
npm run dev:backend
npm run dev:frontend
uvicorn app.main:app --app-dir apps/analytics-service --port 8000
```

### Disclosed Limitations
- All external providers (payments, KYC, email/SMS) use sandbox/mock adapters.
- On Vercel serverless production, Redis/BullMQ is not provisioned (jobs safely fall back to `RECORDED_NO_REDIS` in PostgreSQL) and file uploads write to ephemeral `/tmp/insurecore-uploads` unless S3 or Vercel Blob storage is connected.
- GitHub branch protection rules on `main` must be enabled in the GitHub repository settings UI.
