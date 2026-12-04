# InsureCore – Codebase Guide

## 1. Project Overview

**InsureCore** is a production-style digital insurance policy, underwriting, and claims management platform built as a multi-service monorepo. It separates presentation (Next.js), core transactional business logic & RBAC (Node.js/Express + Prisma/PostgreSQL), quantitative rating, eligibility & claims analytics (Python/FastAPI with `Decimal` arithmetic), and asynchronous job processing (BullMQ/Redis).

All customer, policy, claim, and payment records use synthetic data and clearly marked sandbox/mock integration adapters.

## 2. Repository Structure

```text
insurecore/
├── apps/
│   ├── frontend/                 # Next.js App Router (React, TypeScript, Tailwind, TanStack Query)
│   ├── backend/                  # Express.js REST API, Prisma ORM, BullMQ workers
│   └── analytics-service/        # Python FastAPI premium/eligibility engine & claims analytics
├── packages/
│   ├── shared-types/             # Shared TypeScript DTOs, enums, role & state definitions
│   ├── validation/               # Shared Zod schemas for request/form validation
│   └── api-contracts/            # OpenAPI JSON/YAML spec & typed endpoint constants
├── infrastructure/
│   ├── docker/                   # Base & service-specific Docker configurations
│   ├── nginx/                    # Reverse proxy routing, TLS & security header templates
│   ├── monitoring/               # Health check & logging configuration
│   └── scripts/                  # Backup, restore drill, and local bootstrap scripts
├── docs/                         # Architecture, database, security, API, testing & assessment docs
│   └── diagrams/                 # Mermaid source diagrams (architecture, ER, claims state machine)
├── postman/                      # Postman v2.1 collection for all endpoints
├── .github/workflows/            # CI, Security scanning, and CD workflows
├── docker-compose.yml            # Full multi-container orchestration
├── .env.example                  # Environment variable template (no real secrets)
├── package.json                  # Monorepo workspace definition and root scripts
└── CODEOWNERS                    # Governance rules for migrations, rating rules, security
```

## 3. Application Architectures

### 3.1 Frontend (`apps/frontend`)
- **Framework**: Next.js App Router + React + TypeScript
- **Styling & UI**: Tailwind CSS, custom accessible Shadcn-compatible component primitives, Lucide React icons, Recharts for analytics
- **State & Forms**: TanStack Query v5 for server cache/mutations; React Hook Form + `@hookform/resolvers/zod` + `@insurecore/validation`
- **Route Groups**:
  - `(public)`: Landing, About, Products catalog, Product & Coverage detail pages
  - `(auth)`: Login, Register, Forgot Password, Reset Password
  - `(policyholder)`: Policyholder portal (Dashboard, Profile, Get Quote, Quote Comparison, Policies, Endorsements, Renewals, Claims, Submit Claim, Evidence Upload, Appeals, Settlements, Documents, Notifications)
  - `(agent)`: Agent portal (Customers, Quotes, Policies, Renewals, Reports)
  - `(underwriter)`: Underwriter portal (Pending Applications, Risk & Calculation Review, Decisions, Audit Trail)
  - `(claims)`: Claims Officer portal (Claims Queue, Evidence Review, Assessments, Decisions, Appeals, Settlement Initiation)
  - `(finance)`: Finance Officer portal (Approved Settlements, Sandbox Payments, Reconciliation, Financial Reports)
  - `(admin)`: Administrator portal (Users & Roles, Products & Coverages, Staff Assignments, Audit Logs, System Config, Executive Metrics)

### 3.2 Core Backend (`apps/backend`)
- **Architecture Pattern**: `Route -> Middleware (Auth, RBAC, Validation, Rate Limit) -> Controller -> Service -> Repository -> Prisma (PostgreSQL)`
- **Modules**: `auth`, `users`, `customers`, `agents`, `products`, `coverage`, `quotes`, `underwriting`, `policies`, `endorsements`, `renewals`, `claims`, `evidence`, `assessments`, `appeals`, `settlements`, `payments`, `notifications`, `integrations`, `reports`, `audit`
- **Background Processing**: BullMQ queues & workers (`worker.ts`) backed by Redis for email/SMS delivery, renewal reminders, document verification, payment reconciliation, webhook retries, and analytics snapshots.

### 3.3 Python Analytics & Rating Service (`apps/analytics-service`)
- **Framework**: FastAPI + Pydantic v2 + `decimal.Decimal`
- **Responsibilities**:
  - Versioned premium calculation engine with full line-item breakdown (`v1.0.0`, `v1.1.0`)
  - Policy & claim eligibility verification (dates, status, limits, deductibles, exclusions)
  - Claim potential payout calculation (never auto-approves)
  - Synthetic claims analytics (volume, status/product/period breakdown, processing times, anomaly indicators, risk reporting)

## 4. Shared Packages

- `@insurecore/shared-types`: Canonical role enums, claim & appeal state machines, allowed transition maps, API response envelope types, pagination types.
- `@insurecore/validation`: Reusable Zod schemas shared between frontend forms and backend API validators.
- `@insurecore/api-contracts`: Endpoint route constants and OpenAPI contract helpers.

## 5. Naming Conventions

- **TypeScript files**: `kebab-case` (`claims.service.ts`, `claims.repository.ts`, `claims.controller.ts`)
- **React components**: `PascalCase` (`ClaimStatusBadge.tsx`, `QuoteWizard.tsx`)
- **Python modules**: `snake_case` (`premium_engine.py`, `eligibility_engine.py`)
- **Database tables**: `snake_case` plural (`underwriting_applications`, `claim_status_history`)

## 6. Key Commands

```bash
# Install monorepo JS dependencies
npm install

# Database migrations & synthetic seed (from apps/backend or root)
npm run db:migrate
npm run db:seed

# Development servers
npm run dev:backend
npm run dev:frontend
# Python FastAPI service:
cd apps/analytics-service && uvicorn app.main:app --reload --port 8000

# Automated tests
npm run test:backend
npm run test:frontend
cd apps/analytics-service && pytest -v

# Full Docker Compose stack
docker compose up --build
```
