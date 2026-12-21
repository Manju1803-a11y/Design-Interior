# INTERIO360 Enterprise Upgrade Audit

Audit date: 2026-12-17

## Scope and method

This audit reviewed the existing React/Vite frontend, Express backend, Prisma
schemas, calculation services, security middleware, integrations, tests, and
Render configuration. Existing working functionality and the current
architecture were retained.

## Architecture summary

- React 18 + Vite frontend with Bootstrap, Lucide, Recharts, and Three.js.
- Express + Prisma backend with modular route groups and backend-owned
  financial calculations.
- SQLite development schema and matching PostgreSQL production schema.
- OpenAI and Gemini integrations with local fallback and knowledge retrieval.
- ExcelJS and PDFKit exports.
- Node.js integration/security tests.

## Module status

| Module | Status | Verified position |
| --- | --- | --- |
| Authentication and customer/admin portal isolation | PASS | JWT validation, portal separation, revocation, RBAC, and tests exist. |
| CRM, spreadsheet import, duplicate handling, Meta | PASS | Lead, activity, site visit, import/preview/commit, and Meta workflows exist. |
| Customer/property/project workflows | PASS | Customer 360, property CRUD, requirement wizard, and project history exist. |
| Floor plan upload and verification | PARTIAL | Secure access and format review were improved; DWG/PDF geometry coverage remains limited and AI measurements require verification. |
| 2D design studio | PARTIAL | Grid, library, layers, zoom, save, and 3D handoff exist; advanced wall drawing, dimension editing, PNG/PDF export, and full CAD parity remain incomplete. |
| 3D design engine | PARTIAL | Interactive Three.js, procedural furniture/PBR, camera and lighting controls exist; GLB/procedural asset fidelity and complete multi-room openings remain incomplete. |
| Shared 2D/3D design document | PARTIAL | A common layout payload is saved and room selection now loads the matching revision; atomic revision/component synchronization is still separate. |
| Material catalogue and tenant isolation | PARTIAL | Catalogue and stock workflows exist; company ownership was added to material, vendor, and worker records, with remaining legacy routes requiring review. |
| Geometry quantity/BOM/BOQ | PARTIAL | Geometry-based calculations exist; BOM cost now uses cost price and stock is allocated once across BOM rows. Competing legacy and geometry estimators still need one authoritative versioned pipeline. |
| Costing and finance | PARTIAL | Back-end GST, proposal, invoice, payment, and reporting workflows exist. Commitment-versus-cash accounting and immutable snapshots need a documented policy and broader tests. |
| Labour management | PARTIAL | Attendance, allocation, advances, wages, and reports exist; company scope was added, but project assignment policy needs stricter enforcement by role. |
| Procurement and inventory | PARTIAL | PR, PO, GRN, issue, and stock workflows exist; transaction idempotency and tenant coverage require further hardening. |
| Project execution | PARTIAL | Work orders, DPR, quality, change orders, and handover data exist; workflow audit coverage can be expanded. |
| AI assistant | PARTIAL | Permission-aware OpenAI/Gemini and document retrieval exist. AI output provenance must continue to distinguish suggestions from verified ERP data. |
| Reports and exports | PARTIAL | Excel/PDF and operational reports exist; overview reports now apply project/lead scope more consistently. |
| Responsive UI | PARTIAL | Responsive layouts exist, but automated browser coverage is not part of the configured test command. |
| Production migrations and deployment | FAIL | PostgreSQL schema exists, but there is no checked-in Prisma migration baseline. Production preparation can still fall back to `db push`. |
| Frontend/Mobile automated tests | FAIL | No configured frontend or mobile unit/E2E test script exists. |

## Priority implementation plan

1. **Production data safety**
   - Create and verify a reviewed PostgreSQL migration baseline compatible with
     the deployed database.
   - Separate dependency build from migration/release operations.
   - Fail production startup on missing migrations.
2. **Tenant and project isolation**
   - Complete company ownership coverage for procurement, finance, labour,
     catalogue, and document records.
   - Add cross-company negative tests for catalogue, vendors, workers, reports,
     inventory, and floor plans.
3. **Authoritative design and calculation pipeline**
   - Use one immutable, versioned calculation source.
   - Save design revision, room geometry, and synchronized components
     transactionally.
   - Reconcile legacy estimation with geometry-based quantity calculations.
4. **Floor plan and design accuracy**
   - Add robust PDF/CAD parsers with scale provenance.
   - Implement advanced wall/opening drawing, rotation-aware bounds,
     PNG/PDF export, and multi-room synchronization.
5. **Financial and procurement invariants**
   - Separate purchase commitments from actual payments.
   - Add idempotency keys/constraints for imports, GRN, issues, and payments.
   - Preserve approved calculation snapshots.
6. **Automated QA**
   - Add isolated test startup and disposable database setup.
   - Add Playwright journeys for admin, customer, 2D/3D, CRM, finance, and
     responsive breakpoints.
   - Add CI gates for backend tests and frontend production build.

## Changes completed in this pass

- Added company ownership and indexes for materials, vendors, and labour
  workers in both Prisma schemas.
- Scoped material, vendor, worker, AI, finance, design, inventory, and report
  operations to the authenticated company where a company identifier is now
  available.
- Added floor-plan file signature validation, project reassignment checks,
  approval checks, and unassigned-upload isolation.
- Corrected BOM procurement calculations to use cost price and allocate stock
  once across repeated material rows.
- Persisted 2D underlays in the design payload, added drag undo history,
  bounded complete object extents, and reset state when layout/room changes.
- Corrected project workspace room-to-design revision selection.
- Prevented stale admin analytics responses from overwriting newer filters.
- Added malformed-CAD upload and BOM stock-allocation tests.

## Verification

- Prisma SQLite schema validation: PASS.
- SQLite/PostgreSQL schema parity: PASS except for the intended datasource
  provider difference.
- Frontend production build: PASS.
- Backend regression suite: 100/100 tests passed after correcting the
  compound material SKU lookup in the GRN path.
- New focused quantity test: PASS.
- Security suite: PASS when documented sandbox payment and webhook secrets
  are supplied to the running test server.

## Remaining known issues

- No reviewed migration history exists for production PostgreSQL.
- Full DWG parsing and dimension extraction are not production-complete.
- Save revision and component synchronization still use two API operations.
- The legacy estimator and geometry estimator need a single versioned contract.
- Frontend and mobile E2E tests are not configured in package scripts.
- Payment integration tests depend on explicit sandbox secrets.
- The frontend production bundle is approximately 1.9 MB minified and is not
  code-split enough for the 3D studio.
