# InsureCore – Implementation Plan

1. **Phase 1 – Repository Inspection & Planning**: Inspect workspace, verify local runtimes, establish monorepo structure and documentation baseline.
2. **Phase 2 – Architecture & Database Design**: Define service boundaries (`frontend`, `backend`, `analytics-service`, `worker`), Mermaid diagrams, RBAC matrix, claims state machine, `CODEBASE.md`, `SYSTEM_DESIGN.md`, `DATABASE_DESIGN.md`.
3. **Phase 3 – Infrastructure & Foundation**: Configure npm workspaces, `packages/shared-types`, `packages/validation`, `packages/api-contracts`, `docker-compose.yml`, Nginx reverse proxy, `.env.example`, and health endpoints.
4. **Phase 4 – Express Backend & Worker**: Implement Controller -> Service -> Repository layers across auth, users, customers, agents, products, coverages, quotes, underwriting, policies, endorsements, renewals, claims, evidence, assessments, appeals, settlements, payments, webhooks, notifications, analytics proxy, audit logs, and BullMQ worker.
5. **Phase 5 – Python FastAPI Rating & Analytics**: Implement `Decimal` versioned premium engine, eligibility/claim payout engine, and advisory-only synthetic claims analytics + `pytest` suite.
6. **Phase 6 – Next.js App Router Frontend**: Implement design primitives, AppShell, public catalog, auth pages, and all 6 role portals (Policyholder, Agent, Underwriter, Claims Officer, Finance Officer, Admin).
7. **Phase 7 – Cloud & Vercel Services Integration**: Configure `vercel.json` Services (`frontend`, `backend`, `analytics`), provision Neon Postgres (`insurecore-db`), set secrets, migrate and seed cloud database.
8. **Phase 8 – Testing & Incident Regression**: Execute Python `pytest` + coverage, Backend Vitest + Supertest (including 5 Assessment 15 incident regressions), Frontend Vitest + RTL, and Playwright E2E against live deployment.
9. **Phase 9 – DevOps & CI/CD Governance**: Configure GitHub Actions (`ci.yml`, `security.yml`, `deploy.yml`), `CODEOWNERS`, Dockerfiles, and backup/restore scripts.
10. **Phase 10 – Integration Audit & Strict Final Assessment**: Verify all 10 integration points, generate `INTEGRATION_AUDIT_REPORT.md` and `FINAL_ASSESSMENT_REPORT.md`.
