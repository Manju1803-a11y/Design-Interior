# QA Test Report

Date: 2026-12-17  
Application: DEZINE STREET STUDIO LLP Interior Design ERP

## Environment

- Windows host; Node.js v26.13.0.
- Local API: `http://localhost:4000`; web app: `http://localhost:5173`.
- Prisma development database: SQLite.
- Production target: PostgreSQL schema and Render configuration.
- AI/provider calls use local fallback when API credentials are absent.

## Commands executed

| Command | Result |
| --- | --- |
| `npm test --prefix backend` | PASS — 100/100 tests |
| `npm run build --prefix frontend` | PASS — Vite build completed |
| `npx prisma validate` | PASS |
| `npx prisma db push` | PASS |
| `node --test backend/tests/api.test.js` | PASS — 24/24 |
| `git diff --check` | PASS |

## Test coverage inspected

`api.test.js`, `meta.test.js`, `qa_analytics_3d.test.js`, `rbac.test.js`,
`security.test.js`, `sheets.test.js`, `ai.test.js`,
`ai_platform_upgrade.test.js`, `ai_revisions.test.js`,
`excel_rag_floorplan.test.js`, `openai_agent.test.js`, and
`sheet_preview.test.js`.

New focused coverage was added in `quantity_engine.test.js` and
`security.test.js`.

## Acceptance matrix

| ID | Module | Test case | Expected | Actual | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| QA-001 | Authentication | Login, invalid credentials, expiry, logout, reset, revocation | Authorized access only | All API scenarios passed | PASS | API/security/RBAC suites |
| QA-002 | CRM | Excel/CSV/Meta imports and duplicates | Valid rows persist and duplicates are controlled | Import workflows passed | PASS | sheets/Meta/API suites |
| QA-003 | Floor plan | Upload, CAD validation, correction, approval | Valid data persists; unsafe data is rejected | Upload and analysis paths passed | PASS | floor-plan/security suites |
| QA-004 | 2D design | Save and reload layout | Revision persists | Save/reload and room association verified | PASS | QA analytics 3D |
| QA-005 | 3D design | Furniture, material and rotation persistence | Geometry persists exactly | Save/reload roundtrip passed | PASS | qa_analytics_3d |
| QA-006 | BOM | Geometry, cost, wastage and stock | Correct backend quantities | Cost-rate and one-time stock allocation verified | PASS | quantity_engine.test.js |
| QA-007 | BOQ | GST, rates and totals | Financial totals reconcile | Calculation/export tests passed | PASS | API/engineering suites |
| QA-008 | RBAC | Cross-user/tenant access | Request rejected | Unauthorized requests rejected | PASS | RBAC/security suites |
| QA-009 | Procurement | PR/PO/GRN/issue/stock guard | Workflow remains consistent | Full regression passed | PASS | api.test.js |
| QA-010 | Labour | Attendance, allocation, advances and wages | Values persist accurately | Workflow passed | PASS | api.test.js |
| QA-011 | Exports | Excel and PDF generation | Valid downloadable artifacts | Workbook formulas and PDF paths passed | PASS | API/export suites |
| QA-012 | Browser | Admin login and dashboard rendering | Usable responsive UI | Integrated browser login/dashboard passed | PARTIAL | Chromium-like browser only |

## Summary

- Executed: 100
- Passed: 100
- Failed: 0
- Blocked: 0
- Frontend/mobile E2E package automation: NOT CONFIGURED
- Production acceptance: NOT READY because production migration and deployment
  controls remain incomplete.
