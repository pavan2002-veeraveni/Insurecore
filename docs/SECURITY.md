# InsureCore – Security Architecture & Controls

## 1. Authentication & Token Lifecycle

- **Password Hashing**: `bcryptjs` (cost factor `BCRYPT_ROUNDS`, default 12; minimum 10). Password hashes are never returned in any API response (`select` projections omit `passwordHash`).
- **Access Tokens**: Short-lived JWT (`HS256`, 15m default) containing `sub` (user ID), `roles`, `sessionId`, and `jti`.
- **Refresh Token Rotation & Reuse Detection**:
  - Refresh tokens are stored in `refresh_tokens` as SHA-256 hashes with a `familyId`.
  - Refreshing invalidates the presented token (`revokedAt`, `replacedById`) and issues a new token in the same family.
  - Presenting an already-revoked token triggers **automatic family revocation**, terminating all sessions in that token family and writing a `SECURITY_TOKEN_REUSE_DETECTED` audit record.
- **Logout**: Revokes the active refresh token family and marks `login_sessions.revokedAt`.

## 2. Authorization (RBAC + Resource-Level Ownership)

Every protected endpoint passes through:
1. `authenticate`: Verifies JWT signature, expiry, and active session status.
2. `authorizeRoles(...roles)`: Verifies the user holds at least one required role.
3. **Resource-Level Policy Checks** (in services/controllers):
   - **Policyholder**: Can only read/mutate `Customer`, `Quote`, `Policy`, `Endorsement`, `Renewal`, `Claim`, `ClaimEvidence`, `ClaimAppeal`, `Settlement`, and `PolicyDocument` records where `customer.userId === req.user.id`.
   - **Insurance Agent**: Can access customers assigned via `agent_customer_assignments` and their quotes/policies.
   - **Underwriter / Claims Officer / Finance Officer**: Restricted to their domain operations; cannot elevate roles or read raw auth credentials.
   - **Admin**: System configuration, product management, user/role management, audit log inspection.

## 3. Document & File Upload Security

- **MIME & Extension Allowlist**: Only `application/pdf`, `image/png`, `image/jpeg`, `image/webp` permitted; magic-byte header validation enforced on upload.
- **File Size Limits**: Enforced via `MAX_UPLOAD_SIZE_BYTES` (default 10 MB).
- **Path Traversal Prevention**: Filenames are sanitized and stored under UUID object keys (`<claimId>/<uuid>.<ext>`), never user-supplied filesystem paths.
- **Signed Time-Limited URLs**: Document download generates HMAC-SHA256 signed URLs (`SIGNED_URL_SECRET`, TTL 300s). The download endpoint validates both the HMAC signature/expiry AND re-verifies resource ownership or staff role if authenticated.

## 4. Input Validation, Transport & Injection Defenses

- **Schema Validation**: All API request bodies, query params, and route params are validated with Zod (`@insurecore/validation`).
- **SQL Injection**: Parameterized queries via Prisma ORM; raw locking queries (`SELECT ... FOR UPDATE`) use Prisma's tagged template `$queryRaw` parameterization exclusively.
- **XSS & Headers**: `helmet` security headers (`CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`), React automatic escaping, and strict CORS origin allowlisting.
- **Rate Limiting**: Express rate limiter on `/api/v1/auth/*` (strict brute-force protection) and global `/api/v1/*`.
- **Webhook Verification**: Payment webhooks require valid `X-InsureCore-Signature` HMAC-SHA256 digest over raw body + replay protection via `payment_webhooks.providerEventId`.

## 5. Secrets & Least-Privilege Data Handling

- No hardcoded credentials or keys in source files or Dockerfiles.
- `.env.example` provides placeholders; `.env` is excluded in `.gitignore`.
- Sensitive fields (`passwordHash`, `tokenHash`, internal integration keys, private storage paths) are stripped before serialization.
- PostgreSQL and Redis bind only to internal Docker network interfaces in container deployments.

## 6. Immutable Audit Trail

All security and business-critical events write to `audit_logs` (`actorId`, `actorRole`, `action`, `entityType`, `entityId`, `previousState`, `newState`, `requestId`, `ipAddress`, `reason`, `createdAt`). The backend exposes only `GET /api/v1/audit-logs` (for Admin/Auditor) and never exposes update or delete endpoints for audit logs.
