# InsureCore – System Design

## 1. System Context & Service Boundaries

InsureCore is structured around strict separation of concerns:

1. **Next.js Frontend (`frontend`, Port 3000)**: Renders UI, manages client state via TanStack Query, enforces UX flows, and forwards authenticated requests to the Express API. Never holds database credentials or makes authoritative authorization/financial decisions.
2. **Express Core Backend (`backend`, Port 4000)**: Authoritative transactional coordinator. Owns PostgreSQL schema via Prisma, enforces JWT authentication, RBAC, and record-level ownership checks, executes database transactions for policy issuance, claim transitions, and settlements, emits immutable audit logs, and enqueues asynchronous jobs.
3. **FastAPI Calculation & Analytics Service (`analytics-service`, Port 8000)**: Stateless quantitative engine for `Decimal`-based premium calculation, eligibility evaluation, claim payout estimation, and synthetic claims analytics. Does **not** automatically approve underwriting applications or claims.
4. **BullMQ Worker (`worker`)**: Executes asynchronous side effects (email/SMS dispatch, renewal reminders, webhook retries, payment reconciliation, document scan metadata) using Redis with exponential backoff and dead-letter tracking.
5. **PostgreSQL 16 (Port 5432)** & **Redis 7 (Port 6379)**: Isolated inside the internal Docker network; never exposed publicly in production.
6. **Nginx Reverse Proxy (Port 80/443/8080)**: Terminates TLS, adds security headers, applies edge rate limits, and routes `/api/*` to Express and `/` to Next.js.

## 2. High-Level Architecture Diagram

See [architecture.mmd](file:///C:/Users/chinn/Downloads/insurecore/docs/diagrams/architecture.mmd):

```mermaid
flowchart LR
    U["Browser / API Clients"] --> NX["Nginx Reverse Proxy"]
    NX -->|"/ (App Routes)"| FE["Next.js Frontend :3000"]
    NX -->|"/api/v1/*"| BE["Express Core API :4000"]
    FE -->|"REST JSON + Bearer JWT"| BE
    BE -->|"HTTP + Service Key"| PY["FastAPI Analytics & Rating :8000"]
    BE -->|"Prisma ORM (ACID)"| PG[("PostgreSQL :5432")]
    BE -->|"BullMQ Enqueue"| RD[("Redis :6379")]
    WK["BullMQ Worker"] -->|"Dequeue Jobs"| RD
    WK -->|"Status / Reconciliation"| PG
    BE -->|"Sandbox Adapters"| EXT["Payment / Storage / Email / ID Mock"]
```

## 3. Core Workflows

### 3.1 Authentication & Token Rotation Flow
1. User registers or logs in via `POST /api/v1/auth/login`. Password verified with `bcryptjs` (cost 12).
2. Backend creates a `login_sessions` record and hashed `refresh_tokens` family record in PostgreSQL, returning a short-lived JWT Access Token (15m) and Refresh Token (7d).
3. On `POST /api/v1/auth/refresh`, backend verifies the refresh token hash, marks the old token rotated (`revokedAt`, `replacedById`), and issues a new pair. **Reuse of a revoked refresh token immediately revokes the entire token family** and logs a security audit event.

### 3.2 Quote -> Underwriting -> Policy Issuance Workflow
1. Policyholder or Agent submits quote inputs (`POST /api/v1/quotes`).
2. Express loads product, coverages, and active rule version from PostgreSQL and calls FastAPI `POST /api/v1/premium/calculate` and `POST /api/v1/eligibility/check`.
3. Quote and `quote_items` + `quote_versions` are persisted with `ruleVersion` and `Decimal` breakdown.
4. Submitting a quote (`POST /api/v1/quotes/:id/submit`) creates an `underwriting_applications` record (and runs mock identity verification check if needed).
5. An `UNDERWRITER` reviews risk inputs, calculation breakdown, and records `APPROVED` / `REJECTED` / `INFO_REQUESTED` with mandatory reason in `underwriting_decisions` inside a transaction + audit log.
6. Approved applications can be issued (`POST /api/v1/policies/issue`) inside a PostgreSQL transaction: creates `policies`, `insured_parties`, `policy_coverages`, initial `policy_documents` metadata, `policy_status_history`, and `audit_logs`.

### 3.3 Claims & Appeals State Machine Workflow
See [claims-state-machine.mmd](file:///C:/Users/chinn/Downloads/insurecore/docs/diagrams/claims-state-machine.mmd).
- Every transition validates:
  1. Actor role & resource assignment/ownership
  2. Explicit transition map (`ALLOWED_CLAIM_TRANSITIONS[currentStatus].includes(nextStatus)`)
  3. Idempotency key (`idempotency_keys` table) to prevent duplicate approvals or duplicate settlements
  4. Row-level PostgreSQL lock (`SELECT ... FOR UPDATE` inside `prisma.$transaction`) to block concurrent approval/settlement races
  5. Mandatory `claim_status_history` and immutable `audit_logs` entry.

### 3.4 Settlement & Payment Sandbox Workflow
1. `CLAIMS_OFFICER` initiates settlement on an `APPROVED` claim (`POST /api/v1/settlements`). Unique constraint on `claimId` + transaction lock guarantees at most one active settlement per claim.
2. `FINANCE_OFFICER` processes settlement (`POST /api/v1/settlements/:id/process`) with an `Idempotency-Key` header.
3. Sandbox payment gateway creates `payments` + `payment_transactions` records and emits signed webhook callback (`POST /api/v1/integrations/webhooks/payment`).
4. Webhook handler verifies HMAC-SHA256 signature, checks `payment_webhooks` unique `eventId` for idempotency, transitions settlement/claim to `SETTLED`, and logs audit trail.

## 4. Failure Handling & Scalability

- **External/FastAPI degradation**: Express uses structured timeouts (5s) and returns `503 SERVICE_UNAVAILABLE` with request ID rather than fabricating rates.
- **Database concurrency**: Critical mutations (claim approval, settlement creation, payment execution) use PostgreSQL row-level locking (`FOR UPDATE`) + unique constraints + idempotency keys.
- **Background retries**: BullMQ jobs use exponential backoff (3 attempts) and move exhausted jobs to failed tracking (`background_job_records`) for admin inspection and replay.
