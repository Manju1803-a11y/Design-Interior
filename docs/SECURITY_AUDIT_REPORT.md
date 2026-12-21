# Security Audit Report

Date: 2026-12-17

## Verified controls

- JWT authentication, expiry, portal separation, logout, and session revocation.
- Permission checks and project scope enforcement.
- Upload extension, signature, filename, and content checks.
- Authorized private document downloads.
- Password hashing and single-use reset tokens.
- Login and sensitive-operation rate limiting.
- Razorpay HMAC, amount/currency, idempotency and race protection.
- Meta webhook signature and OAuth token encryption.
- Helmet and production CORS/CSP controls.

## Resolved findings

| Finding | Resolution | Status |
| --- | --- | --- |
| Cross-tenant catalog data | Added company ownership to materials, vendors and workers; scoped key routes | RESOLVED |
| Floor-plan object access gap | Added company/uploader and target-project checks | RESOLVED |
| CAD spoofing | Added DXF/DWG signature validation | RESOLVED |
| Unscoped management report | Scoped report queries by lead/project access | RESOLVED |
| Labour tenant mutations | Scoped worker, attendance, assignment and payments by company | RESOLVED |

## Outstanding risks

| Risk | Severity | Required action |
| --- | --- | --- |
| No production migration baseline | High | Create/review PostgreSQL migrations before deployment |
| Legacy procurement records lack direct company ownership | High | Add migration-backed company fields and tests |
| Async Express 4 failures can reject without response | High | Apply a shared async error boundary consistently |
| In-memory rate limiting is per process | Medium | Use Redis/shared throttling in multi-instance production |
| Payment tests need explicit sandbox secrets | Medium | Start isolated test servers with test-only environment values |

Backend verification: 100 passed, 0 failed, including auth, RBAC, tenant
isolation, upload attack, payment, revocation and private-document checks.
