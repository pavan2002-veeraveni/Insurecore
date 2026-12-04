# InsureCore – API Documentation

All Core Backend endpoints are served under `/api/v1` (Port `4000`, or via Nginx `/api/v1`).
Interactive Swagger/OpenAPI UI is exposed at `GET /api/docs` (Express) and `GET /docs` (FastAPI on Port `8000`).
A ready-to-import Postman collection is located at [InsureCore.postman_collection.json](file:///C:/Users/chinn/Downloads/insurecore/postman/InsureCore.postman_collection.json).

## Response Envelope

Success:
```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 42 },
  "requestId": "req_01J..."
}
```

Error:
```json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to access this resource",
    "details": []
  },
  "requestId": "req_01J..."
}
```

## Endpoint Matrix

### Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Public — Register policyholder account + customer profile
- `POST /api/v1/auth/login` — Public — Authenticate and receive JWT access + refresh tokens
- `POST /api/v1/auth/refresh` — Public (refresh token) — Rotate refresh token; detects reuse
- `POST /api/v1/auth/logout` — Authenticated — Revoke active session & token family
- `POST /api/v1/auth/forgot-password` — Public — Generate synthetic password reset token
- `POST /api/v1/auth/reset-password` — Public — Reset password using token
- `GET /api/v1/auth/me` — Authenticated — Current user profile & roles

### Users, Customers & Agents (`/api/v1/users`, `/api/v1/customers`, `/api/v1/agents`)
- `GET /api/v1/users` — `ADMIN` — Paginated user list
- `PATCH /api/v1/users/:id/roles` — `ADMIN` — Assign/update roles (audited)
- `GET /api/v1/customers` — `AGENT`, `UNDERWRITER`, `CLAIMS_OFFICER`, `ADMIN` — Customer directory (Agents scoped to assigned customers)
- `POST /api/v1/customers` — `AGENT`, `ADMIN` — Register customer
- `GET /api/v1/customers/:id` — Owner / assigned `AGENT` / Staff — Customer details, addresses, contacts
- `PATCH /api/v1/customers/:id` — Owner / assigned `AGENT` / `ADMIN` — Update customer profile
- `POST /api/v1/customers/:id/verify-identity` — `AGENT`, `UNDERWRITER`, `ADMIN` — Mock identity verification adapter
- `GET /api/v1/agents/assignments` — `AGENT`, `ADMIN` — Assigned customers

### Products & Coverages (`/api/v1/products`, `/api/v1/coverages`)
- `GET /api/v1/products` — Public — Browse active insurance products, coverages, exclusions
- `POST /api/v1/products` — `ADMIN` — Create insurance product + coverages
- `GET /api/v1/products/:id` — Public — Product detail with coverages, exclusions, eligibility & premium rules
- `PATCH /api/v1/products/:id` — `ADMIN` — Update product or publish new version
- `GET /api/v1/coverages` — Public — List coverages
- `POST /api/v1/coverages` — `ADMIN` — Create coverage definition

### Quotes & Underwriting (`/api/v1/quotes`, `/api/v1/underwriting`)
- `POST /api/v1/quotes` — `POLICYHOLDER`, `AGENT` — Generate quote via FastAPI Decimal rating & eligibility service
- `GET /api/v1/quotes` — Authenticated (scoped by role/ownership) — List quotes
- `GET /api/v1/quotes/:id` — Owner / assigned `AGENT` / `UNDERWRITER` / `ADMIN` — Quote details & calculation breakdown
- `POST /api/v1/quotes/:id/submit` — Owner / assigned `AGENT` — Submit quote for underwriting
- `GET /api/v1/underwriting/applications` — `UNDERWRITER`, `ADMIN` — Underwriting queue
- `GET /api/v1/underwriting/applications/:id` — `UNDERWRITER`, `ADMIN` — Application + risk & eligibility detail
- `POST /api/v1/underwriting/applications/:id/decisions` — `UNDERWRITER` — Record `APPROVED` / `REJECTED` / `INFO_REQUESTED` with mandatory reason

### Policies, Endorsements & Renewals (`/api/v1/policies`)
- `POST /api/v1/policies/issue` — `POLICYHOLDER` (own approved quote), `AGENT`, `UNDERWRITER`, `ADMIN` — Transactional policy issuance
- `GET /api/v1/policies` — Authenticated (scoped by role/ownership) — List policies
- `GET /api/v1/policies/:id` — Owner / assigned `AGENT` / Staff — Policy details, coverages, documents, status history
- `POST /api/v1/policies/:id/endorsements` — Owner / `AGENT` — Request policy endorsement
- `PATCH /api/v1/policies/:id/endorsements/:endorsementId` — `UNDERWRITER`, `ADMIN` — Approve/reject endorsement
- `POST /api/v1/policies/:id/renewals` — Owner / `AGENT` — Request or process policy renewal

### Claims, Evidence, Assessments & Appeals (`/api/v1/claims`)
- `POST /api/v1/claims` — `POLICYHOLDER` (own active policy), `AGENT` — Create/submit claim (`Idempotency-Key` supported)
- `GET /api/v1/claims` — Authenticated (scoped by role/ownership) — List claims with status/product/search filters
- `GET /api/v1/claims/:id` — Owner / Staff — Full claim details, timeline, evidence, assessments, appeals
- `POST /api/v1/claims/:id/submit` — Owner — Submit a `DRAFT` claim into `SUBMITTED` -> `VALIDATING`
- `POST /api/v1/claims/:id/evidence` — Owner / `CLAIMS_OFFICER` — Multipart file upload (MIME + size validated)
- `GET /api/v1/claims/:id/evidence/:evidenceId/download-url` — Owner / Staff — Generate time-limited signed URL
- `GET /api/v1/evidence/signed/:token` — Signed HMAC token — Download evidence securely
- `POST /api/v1/claims/:id/assign` — `CLAIMS_OFFICER`, `ADMIN` — Assign claims officer
- `POST /api/v1/claims/:id/assess` — `CLAIMS_OFFICER`, `ADMIN` — Record specialist assessment & FastAPI claim estimate
- `POST /api/v1/claims/:id/decisions` — `CLAIMS_OFFICER` — Transition/approve/reject/request evidence (row-locked + idempotent)
- `POST /api/v1/claims/:id/appeals` — Owner — Submit appeal on `REJECTED` claim
- `POST /api/v1/claims/:id/appeals/:appealId/decisions` — `CLAIMS_OFFICER`, `ADMIN` — Review & decide appeal

### Settlements, Payments & Webhooks (`/api/v1/settlements`, `/api/v1/payments`, `/api/v1/integrations`)
- `GET /api/v1/settlements` — `CLAIMS_OFFICER`, `FINANCE_OFFICER`, `ADMIN`, `POLICYHOLDER` (own) — List settlements
- `POST /api/v1/settlements` — `CLAIMS_OFFICER`, `FINANCE_OFFICER` — Initiate settlement for `APPROVED`/`APPEAL_APPROVED` claim (unique per claim)
- `GET /api/v1/settlements/:id` — Owner / Finance / Claims / Admin — Settlement detail
- `POST /api/v1/settlements/:id/process` — `FINANCE_OFFICER` — Execute sandbox payout (`Idempotency-Key` required)
- `GET /api/v1/payments` — `FINANCE_OFFICER`, `ADMIN` — Payment ledger & reconciliation status
- `POST /api/v1/payments/reconcile` — `FINANCE_OFFICER`, `ADMIN` — Run payment reconciliation
- `POST /api/v1/integrations/webhooks/payment` — Signed HMAC Webhook — Idempotent sandbox payment confirmation/failure

### Analytics, Notifications & Audit (`/api/v1/analytics`, `/api/v1/notifications`, `/api/v1/audit-logs`)
- `GET /api/v1/analytics/claims` — Staff — Claims volume, status, product & period trends (proxied from FastAPI)
- `GET /api/v1/analytics/processing-time` — Staff — Average processing & pending duration
- `GET /api/v1/analytics/anomalies` — Staff — Synthetic anomaly indicators & risk report
- `GET /api/v1/analytics/reports` — `FINANCE_OFFICER`, `ADMIN` — Financial & operational summary
- `GET /api/v1/notifications` — Authenticated — User's notifications
- `PATCH /api/v1/notifications/:id/read` — Authenticated — Mark notification read
- `GET /api/v1/audit-logs` — `ADMIN` — Filterable immutable audit log viewer

### FastAPI Analytics & Rating Service (`http://analytics-service:8000`)
- `POST /api/v1/premium/calculate`
- `POST /api/v1/eligibility/check`
- `POST /api/v1/claims/calculate`
- `GET /api/v1/rules/versions`
- `GET /api/v1/analytics/claims`
- `GET /api/v1/analytics/processing-time`
- `GET /api/v1/analytics/anomalies`
- `GET /api/v1/analytics/reports`
- `GET /health` & `GET /ready`
