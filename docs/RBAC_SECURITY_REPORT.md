# DEZINE STREET STUDIO ERP — Complete RBAC, Data Isolation & Security Audit Report

**Live Production URL:** https://dezinestreetstudiollp-1.onrender.com  
**Repository:** https://github.com/rsrtechec-source/DezineStreetStudioLLP  
**Audit & Implementation Date:** 2026-12-04  

---

## 1. Existing Architecture & Bugs Identified

| # | Bug / Vulnerability Identified | Root Cause | Resolution Implemented |
|---|---|---|---|
| 1 | Over-permissive `STAFF_ROLES` on CRM, Partners, Finance & Costing | `crmRoutes.js`, `partnerRoutes.js`, `financeReportRoutes.js`, `engineeringRoutes.js` used `auth(STAFF_ROLES)` allowing any staff member (e.g. Site Supervisor, Labour Manager, Finance) to read all CRM leads, vendor payments, and financial summaries. | Replaced with centralized `requirePermission(module, action)` default-deny middleware backed by DB `RolePermission` matrix. |
| 2 | Horizontal Data Leakage (No Data-Level Scoping) | `GET /api/dashboard`, `GET /api/projects`, `GET /api/crm/leads`, `GET /api/crm/analytics`, `GET /api/customers` returned all company records for all staff roles. | Implemented `buildProjectScopeWhere` and `buildLeadScopeWhere` enforcing `OWN`, `ASSIGNED`, `TEAM`, `PROJECT`, `COMPANY`, and `GLOBAL` scopes in Prisma queries before data reaches the API response. |
| 3 | Unsafe Mass-Assignment on `PATCH /api/users/:id` | `server.js` passed raw `req.body` directly into `prisma.user.update`. | Replaced with strict field whitelist, self-role-escalation guard, `SUPER_ADMIN` assignment guard, and `companyId` boundary check. |
| 4 | No Instant Session Revocation on Role/Status Change | JWTs lacked a `tokenVersion` check against the database. | Added `User.tokenVersion` (embedded in JWT `tv` claim) and `UserSession` tracking; role/status/password changes or explicit session revocation immediately reject old JWTs (`401`). |
| 5 | Static Frontend Sidebar & No Access Denied Screen | `Sidebar.jsx` rendered all 25+ modules for every non-customer user regardless of role. | Sidebar now dynamically filters sections/items from `/api/auth/me` `permissions`, and `App.jsx` renders a `403 — Access Denied` screen on unauthorized direct views. |
| 6 | Customer Costing Access Edge Case | Changing `GET /projects/:id/costing` to `projects:VIEW` briefly permitted Customers with `projects:VIEW` to call internal costing. | Added explicit `isCustomerRole` `403` guard on internal `/projects/:id/costing`. |
| 7 | Non-Atomic RBAC Seeding Risk | Partial system-role permission seeding could leave a baseline role incomplete if interrupted. | Wrapped baseline role permission seeding in atomic `prisma.$transaction` with completeness verification. |

---

## 2. Database Changes & Migration Report

Updated `backend/prisma/schema.prisma` and `backend/prisma/schema.postgres.prisma`:
- **Extended `User`:** `roleId`, `companyId` (default `"default"`), `teamId`, `managerId`, `assignedLocation`, `tokenVersion`, `lastLoginAt`, `@@index([companyId, role])`.
- **Extended `Lead` & `Project`:** `companyId`, `teamId`, `assignedUserId`, `createdById`, `assignedVisualizerId`, `assignedSupervisorId`, and `UserProject` assignments.
- **Added RBAC Models:** `Role`, `Permission` (`@@unique([module, action])`), `RolePermission` (`dataScope: OWN | ASSIGNED | TEAM | PROJECT | DEPARTMENT | COMPANY | GLOBAL`), `UserProject` (`@@unique([userId, projectId])`), and `UserSession`.
- **Migration Status:** `npx prisma validate`, `npx prisma db push`, and `npx prisma generate` all exited `0`. Existing user records were preserved and linked to `Role` records without overwriting roles.

---

## 3. Baseline Roles & Data Scopes

Configured 24 baseline system roles (including all 16 requested roles + legacy aliases):
- `SUPER_ADMIN` (`GLOBAL`), `BUSINESS_ADMIN` / `ADMIN` (`COMPANY`), `STUDIO_MANAGER` (`COMPANY`/`TEAM`)
- `SALES_EXECUTIVE` (`ASSIGNED`/`OWN` CRM leads, follow-ups, site visits, assigned customers)
- `ARCHITECT`, `INTERIOR_DESIGNER` / `DESIGNER`, `THREE_D_VISUALIZER` (`ASSIGNED`/`PROJECT` projects, 2D/3D, design approvals, documents)
- `PROJECT_MANAGER`, `SITE_SUPERVISOR` (`ASSIGNED`/`PROJECT` sites, tasks, DPR, quality checks, attendance, requisitions)
- `PROCUREMENT_MANAGER` / `PROCUREMENT`, `STORE_MANAGER` (`COMPANY` vendors, suppliers, PR, PO, GRN, inventory)
- `FINANCE_MANAGER` / `FINANCE`, `ACCOUNTANT` (`COMPANY` finance, invoices, payments, expenses, financial reports)
- `HR_MANAGER`, `LABOUR_MANAGER` (`COMPANY` employees, labour workers, attendance, wages)
- `CLIENT` / `CUSTOMER` (`OWN` own projects, properties, approved designs, invoices), `CONTRACTOR`, `VENDOR`

---

## 4. Automated RBAC, Security & Regression Test Results (`40 / 40 PASS`)

Executed via `node --test tests/*.test.js` in `backend/`:

| Test ID | Role / Scope Tested | Description | Expected & Actual Result | Status |
|---|---|---|---|---|
| `RBAC-001` | `SUPER_ADMIN` | Access `/api/rbac/roles`, `/api/rbac/permissions`, `/api/rbac/users` | `200 OK` with full baseline roles & matrices | **PASS** |
| `RBAC-002` & `RBAC-003` | `SALES_EXECUTIVE` A & B | Sales A retrieves own leads; blocked from Sales B private leads (`GET` excluded, `PATCH` `404`) | Strictly isolated to own/assigned leads | **PASS** |
| `RBAC-004` & `RBAC-005` | `ARCHITECT`, `SITE_SUPERVISOR` | Retrieve only assigned `UserProject` records; unassigned project `404` | Only assigned project returned | **PASS** |
| `RBAC-006` & `RBAC-007` | `FINANCE_MANAGER`, `HR_MANAGER`, `SALES_EXECUTIVE` | Finance blocked from CRM/HR; HR blocked from CRM/Finance; Sales blocked from Finance/Users | All unauthorized cross-module calls rejected `403` | **PASS** |
| `RBAC-009` & `RBAC-010` | `SALES_EXECUTIVE`, `BUSINESS_ADMIN` | Self-promotion via `/api/rbac/users/:id` or `/api/auth/profile` and `BUSINESS_ADMIN` creating `SUPER_ADMIN` | Rejected `403` / stripped untrusted fields | **PASS** |
| `RBAC-011` & `RBAC-012` | `ARCHITECT` | Dashboard metrics omit CRM lead counts & audit logs; Excel export on unassigned project blocked | `leads: 0`, `auditLogs: []`, export `403` | **PASS** |
| `RBAC-013` | `SUPER_ADMIN` -> `SALES_EXECUTIVE` B | Revoke sessions via `/api/rbac/users/:id/revoke-sessions` | Subsequent request with old JWT immediately rejected `401` | **PASS** |
| `RBAC-014` & `RBAC-015` | `BUSINESS_ADMIN` (Tenant B) & `SUPER_ADMIN` | Tenant B admin cannot list `default` company users; custom role creation succeeds | Tenant isolation enforced; custom role `201` | **PASS** |
| Regression (`api.test.js` 1–23 + `meta.test.js` M1–M6) | All portals & modules | Security, Estimation, BOQ/BOM, ExcelJS, Procurement, Labour, Execution, Meta Lead Ads | **29 / 29 PASS** (`0` failures) | **PASS** |

**Frontend Production Build:** `npm run build --prefix frontend` -> `2225 modules transformed`, `0` errors.
