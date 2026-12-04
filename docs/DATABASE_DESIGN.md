# InsureCore – Database Design

## 1. Authoritative Storage & Principles

- **Engine**: PostgreSQL 16 (single authoritative system of record)
- **ORM & Migrations**: Prisma ORM with versioned SQL migrations under `apps/backend/prisma/migrations/`
- **Monetary Precision**: All premiums, deductibles, limits, claimed amounts, assessed amounts, settlements, and payments use `DECIMAL(14, 2)` (never IEEE-754 floats).
- **Timestamps**: Stored consistently in UTC (`TIMESTAMPTZ`).
- **Identifiers**: UUID primary keys (`@id @default(uuid())`) and unique business identifiers (`policyNumber`, `quoteNumber`, `claimNumber`, `settlementNumber`).
- **Immutability**: `audit_logs`, `claim_status_history`, `policy_status_history`, and `payment_transactions` are append-only in application logic.

## 2. Entity Groups & Ownership

| Group | Tables | Owner Module |
|---|---|---|
| Identity & RBAC | `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `refresh_tokens`, `login_sessions` | `auth`, `users` |
| Customers & Agents | `customers`, `customer_addresses`, `customer_contacts`, `agents`, `agent_customer_assignments` | `customers`, `agents` |
| Products & Rules | `insurance_products`, `product_versions`, `coverages`, `product_coverages`, `exclusions`, `eligibility_rules`, `premium_rules`, `premium_rule_versions` | `products`, `coverage` |
| Quotes & Underwriting | `quotes`, `quote_items`, `quote_versions`, `underwriting_applications`, `underwriting_reviews`, `underwriting_decisions` | `quotes`, `underwriting` |
| Policies | `policies`, `insured_parties`, `policy_coverages`, `policy_documents`, `endorsements`, `renewals`, `policy_status_history` | `policies`, `endorsements`, `renewals` |
| Claims | `claims`, `claim_items`, `claim_evidence`, `claim_assessments`, `claim_assignments`, `claim_decisions`, `claim_appeals`, `claim_status_history` | `claims`, `evidence`, `assessments`, `appeals` |
| Settlements & Payments | `settlements`, `payments`, `payment_transactions`, `payment_webhooks`, `payment_reconciliation` | `settlements`, `payments` |
| System & Audit | `audit_logs`, `notifications`, `notification_templates`, `integration_events`, `webhook_events`, `idempotency_keys`, `background_job_records` | `audit`, `notifications`, `integrations` |

## 3. Critical Constraints & Invariants

1. **Duplicate Claim Prevention**: `(policy_id, incident_date, claim_type)` or explicit `idempotency_key` + unique `claim_number` prevents accidental duplicate claim submissions.
2. **Duplicate Settlement Prevention**: `settlements.claim_id` has a `@unique` constraint, ensuring one active/completed settlement per claim at the database level in addition to row locking (`SELECT ... FOR UPDATE`).
3. **Duplicate Payment / Webhook Prevention**: `payments.idempotency_key` (`@unique`), `payment_webhooks.provider_event_id` (`@unique`), and `idempotency_keys.(scope, key)` (`@unique`).
4. **Referential Integrity**: Foreign keys across all parent-child relationships (`ON DELETE RESTRICT` for financial, policy, and claim records; `ON DELETE CASCADE` only for ephemeral token/address sub-records).

## 4. Index Strategy

- Auth: `users(email)`, `refresh_tokens(token_hash)`, `refresh_tokens(family_id)`
- Ownership lookups: `policies(customer_id, status)`, `claims(customer_id, status)`, `claims(policy_id, status)`, `quotes(customer_id, status)`
- Staff queues: `underwriting_applications(status, assigned_underwriter_id)`, `claims(status, assigned_officer_id)`, `settlements(status)`
- Audit & Idempotency: `audit_logs(entity_type, entity_id, created_at)`, `audit_logs(actor_id, created_at)`, `idempotency_keys(scope, key)`

## 5. ER Diagram

See [er-diagram.mmd](file:///C:/Users/chinn/Downloads/insurecore/docs/diagrams/er-diagram.mmd).

## 6. Transaction Boundaries

- **Policy Issuance**: Single `prisma.$transaction` inserting `Policy`, `InsuredParty`, `PolicyCoverage[]`, `PolicyDocument`, `PolicyStatusHistory`, updating `Quote` & `UnderwritingApplication`, and inserting `AuditLog`.
- **Claim Transition & Approval**: Single `prisma.$transaction` acquiring `SELECT ... FOR UPDATE` on `claims` row, verifying valid state transition, recording `ClaimDecision` (if approval/rejection), inserting `ClaimStatusHistory`, and inserting `AuditLog`.
- **Settlement Creation & Payout**: Single `prisma.$transaction` locking `claims` and `settlements`, checking `idempotency_keys`, inserting/updating `Settlement`, `Payment`, `PaymentTransaction`, `ClaimStatusHistory`, and `AuditLog`.
