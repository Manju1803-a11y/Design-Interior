# Deployment Readiness Report

Date: 2026-12-17

## Decision

**NOT READY FOR PRODUCTION**

The build and configured tests pass, but the production migration and upload
storage paths are not safe enough for production approval.

## Checks

| Check | Status |
| --- | --- |
| Frontend production build | PASS |
| Backend tests | PASS — 100/100 |
| Prisma local schema | PASS |
| SQLite/PostgreSQL schema parity | PASS except datasource provider |
| Health endpoint | PASS |
| Render blueprint | PARTIAL |
| PostgreSQL migration history | FAIL — no migration directory |
| Safe upgrade proof against production copy | FAIL |
| Persistent private upload storage | PARTIAL |
| Environment variable validation | PARTIAL |
| CORS/origin configuration | PARTIAL |
| Frontend/mobile E2E CI | FAIL |
| Shared multi-instance throttling | FAIL |

## Blockers

1. Add reviewed PostgreSQL baseline and forward migrations.
2. Do not silently replace production migrations with `db push`.
3. Verify upgrade against a copy of the real production database.
4. Configure persistent private disk/object storage.
5. Run migrations as a release step separate from the build.
6. Validate all `JWT`, `CLIENT_ORIGIN`, `META`, `RAZORPAY`, `OPENAI`,
   `GEMINI`, and `DATABASE_URL` values.
7. Add CI build, test, migration, and browser E2E gates.
8. Validate backup, restore, and rollback procedures.

Production approval requires a staged PostgreSQL run covering auth, RBAC, CRM,
floor plans, 2D/3D save, BOM/BOQ, payments, exports, labour, procurement and
health checks.
