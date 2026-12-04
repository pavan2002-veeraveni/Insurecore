# InsureCore – Digital Insurance Policy, Underwriting & Claims Management Platform

**InsureCore** is a modular, production-style full-stack insurance management platform satisfying all 15 InsureCore Project Assessment criteria.

## Technology Stack

- **Frontend (`apps/frontend`)**: Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, React Hook Form + Zod, Recharts, Lucide React
- **Core Backend (`apps/backend`)**: Node.js, Express, TypeScript, Prisma ORM, PostgreSQL 16, Redis + BullMQ, JWT + Refresh Token Rotation, RBAC + Record-Level Ownership, Swagger/OpenAPI
- **Analytics & Rating Engine (`apps/analytics-service`)**: Python 3, FastAPI, Pydantic v2, `Decimal` monetary arithmetic, pytest + HTTPX
- **Shared Packages (`packages/*`)**: `@insurecore/shared-types`, `@insurecore/validation`, `@insurecore/api-contracts`
- **Infrastructure**: Docker Compose, Nginx reverse proxy, GitHub Actions CI/CD & security scanning

## Single-Command Local Startup (Docker Compose)

1. Copy environment template:
   ```bash
   cp .env.example .env
   ```
2. Start all services (PostgreSQL, Redis, FastAPI Analytics, Express API, BullMQ Worker, Next.js Frontend, Nginx):
   ```bash
   docker compose up --build
   ```
3. Seed synthetic demonstration data:
   ```bash
   docker compose exec backend npx tsx prisma/seed.ts
   ```
4. Open `http://localhost:8080` (Nginx), `http://localhost:4000/api/docs` (Swagger), or `http://localhost:8000/docs` (FastAPI OpenAPI).

## Synthetic Demo Accounts

All seeded accounts share the synthetic password `InsureCore!2026`:

- Policyholder: `policyholder@insurecore.test` (and `policyholder2@insurecore.test` for isolation checks)
- Agent: `agent@insurecore.test`
- Underwriter: `underwriter@insurecore.test`
- Claims Officer: `claims@insurecore.test`
- Finance Officer: `finance@insurecore.test`
- Administrator: `admin@insurecore.test`

## Documentation

- [Codebase Guide](docs/CODEBASE.md)
- [System Design](docs/SYSTEM_DESIGN.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Security Architecture](docs/SECURITY.md)
- [Deployment & Recovery](docs/DEPLOYMENT.md)
- [Testing & Incident Simulation](docs/TESTING.md)
- [15 Assessments Matrix](docs/ASSESSMENTS.md)
