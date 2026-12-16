# INTERIO360 — Existing Project Audit (`docs/PROJECT_AUDIT.md`)

**Inspection Date:** 2026-12-01  
**Workspace Root:** `c:\Users\HarishRuler\OneDrive\Desktop\interior_design_erp_source_code`

---

## 1. Current Architecture & Dependencies

- **Backend (`backend/`)**
  - **Runtime & Framework:** Node.js (`type: "module"`), Express `^4.21.2`, Helmet `^8.0.0`, CORS `^2.8.5`, Morgan `^1.10.0`, Zod `^3.24.2`, bcryptjs `^2.4.3`, jsonwebtoken `^9.0.2`.
  - **Database & ORM:** Prisma (`@prisma/client` / `prisma` `^6.5.0`, generated `v6.19.3`). Active local datasource is SQLite (`backend/prisma/dev.db`) with `backend/prisma/schema.postgres.prisma` maintained for PostgreSQL deployment.
  - **Structure:** `src/server.js` (REST API), `src/middleware/auth.js` (JWT auth, RBAC, `accessibleProject`, `recordAudit`), `src/services/estimationEngine.js` (BOM/BOQ formula engine), `prisma/schema.prisma`, `prisma/seed.js`.
- **Frontend (`frontend/`)**
  - **Framework & Build:** React `^18.3.1`, Vite `^6.0.7`, TypeScript devDep `^5.7.2` (source files are `.jsx`).
  - **Libraries:** `lucide-react ^0.468.0`, `recharts ^3.11.3`, `three ^0.187.0`.
  - **Structure:** `src/App.jsx`, `src/main.jsx`, `src/styles/theme.css`, `src/components/` (`Sidebar`, `TopNav`, `TwoDStudio`, `ThreeCanvas`, `Modals`, `CommandPalette`, `UI`), `src/pages/` (`PublicWebsite`, `AdminDashboard`, `CustomerDashboard`, `ProjectWorkspace`, `DesignStudioPage`, `BoqBomPage`, `ProposalsPage`, `RequirementWizardPage`, `MaterialsPage`, `CustomersPage`, `AnalyticsPage`, `OperationsPages`, `AIAssistantPage`).
- **Mobile (`mobile/`)**
  - Expo `~52.0.0`, Expo Router `~4.0.0`, React Native `0.76.5` (minimal starter login + project list).
- **Environment Variables Configured (keys only):** `DATABASE_URL`, `JWT_SECRET`, `PORT`, `CLIENT_ORIGIN` in `backend/.env`. Optional `OPENAI_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` supported gracefully with fallback.

---

## 2. Existing Working Functionality

1. **Public Website:** Home, filterable Project Gallery, Packages & Pricing, About & FAQ, and Consultation Enquiry form persisting to `Lead` table (`POST /api/public/enquiries`).
2. **Authentication & RBAC:** JWT login (`POST /api/auth/login`), customer registration (`POST /api/auth/register`), role guards, and customer isolation (`customerId === req.user.id`).
3. **2D & 3D Design Engine:** `TwoDStudio.jsx` (feet coordinate grid, snap-to-grid, undo/redo, layers, underlay image upload, version saving) synced 1:1 with `ThreeCanvas.jsx` (Three.js WebGL room, walls, floor, ceiling, orbit controls, isometric/top-down/walkthrough presets, day/night lighting, PNG export).
4. **BOM & BOQ Engine:** Room-wise & category-wise formula BOQ (material + labour rates, GST) and wastage-adjusted BOM (`Economy`, `Standard`, `Premium`, `Luxury`), inline admin editing, CSV/Excel and Print/PDF export.
5. **Proposals, Execution, Procurement, Finance & AI:** Versioned proposals with transactional approval generating milestone invoices, WBS task tracking, PO + GRN inventory increment, Razorpay sandbox order & settlement, file uploads to `/uploads`, support tickets, audit logs, and context-isolated AI assistant.

---

## 3. Gaps, Technical Issues & Inconsistencies Identified

1. **Legacy CSS Conflict:** `frontend/src/main.jsx` still imports `frontend/src/style.css` before `App.jsx` imports `styles/theme.css`. Needs removal of legacy `style.css` import.
2. **Portal-Separated Authentication & URL Routing (Phase 2):**
   - App currently routes via internal React state rather than real URL paths (`/`, `/login`, `/register`, `/forgot-password`, `/admin/login`, `/customer/...`, `/admin/...`).
   - `/api/auth/login` does not enforce portal isolation (`portal: 'customer' | 'admin'` check so customer login rejects staff/admin accounts and admin login rejects customer accounts).
   - Missing Forgot/Reset Password and Change Password flows (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `PUT /api/auth/password`).
3. **Customer 360 & CRM Kanban (Phase 4):**
   - `CustomersPage.jsx` lacks a dedicated **Customer 360** drill-down view (personal info, properties, projects, proposals, invoices/payments, documents, support tickets, internal notes, staff assignment, activate/deactivate, activity timeline).
   - `LeadsCrmPage` lacks a **Kanban Lead Pipeline** view with stage transitions.
4. **Property Management CRUD (Phase 3.2):**
   - Missing `PUT /api/properties/:id` and `DELETE /api/properties/:id` endpoints and Edit/Delete actions in `PropertiesPage.jsx`.
5. **Proposal Immutability & Payment Idempotency (Phases 11 & 14):**
   - `PATCH /api/proposals/:id/status` does not yet block modifications to already-`APPROVED` proposals (immutability rule: changes must create a new version).
   - `POST /api/invoices/:id/verify-payment` does not yet enforce idempotency against already-paid invoices or duplicate `transactionRef`.
6. **Automated Test Suite (Phase 20):**
   - No automated backend integration/security test suite exists yet to continuously verify RBAC, customer isolation, calculations, and financial transactions.

---

## 4. Implementation Priorities

1. **Milestone A (Architecture & Cleanup):** Remove legacy `style.css` import from `main.jsx`; add URL-synced routing (`window.history.pushState` / `popstate`) supporting `/`, `/login`, `/register`, `/forgot-password`, `/admin/login`, `/customer`, `/admin`.
2. **Milestone B (Portal Auth & Security):** Enforce portal separation on `POST /api/auth/login` (`portal: 'customer' | 'admin'`), add Forgot/Reset Password & Change Password APIs + UI, and support role-based admin landing routes.
3. **Milestone C (Customer 360, CRM Kanban & Property CRUD):** Add `GET/PATCH /api/customers/:id/360`, internal notes, staff assignment, activate/deactivate, Property Edit/Delete, and Kanban CRM board.
4. **Milestone D (Proposal Immutability & Payment Idempotency):** Harden `PATCH /api/proposals/:id/status` and `POST /api/invoices/:id/verify-payment`.
5. **Milestone E (Automated QA Suite & Browser Verification):** Write and run automated backend integration & security tests (`npm test` in `backend/`) and verify live UI across desktop & mobile widths.

## 5. Enterprise Interior Design & Turnkey ERP Upgrade Audit (2026-12-02)

Following completion of Milestones A–E (Render unified deployment setup, brand normalization to **Aura Interiors**, hidden credential security, and 8/8 passing API tests), this upgrade expands the platform into a complete connected turnkey ERP:

| # | Business Area | Current Status (Pre-Upgrade) | Enterprise ERP Target |
|---|---|---|---|
| 1 | **CRM & Lead Generation** | Basic `Lead` model + stage Kanban + convert to customer/project | Full 9-stage pipeline (`NEW` -> `CONTACTED` -> `SITE_VISIT_SCHEDULED` -> `SITE_VISIT_COMPLETED` -> `QUALIFIED` -> `QUOTATION_SENT` -> `NEGOTIATION` -> `WON` / `LOST`), follow-up logs (`LeadActivity`), Site Visit scheduling/measurement recording (`SiteVisit`), duplicate lead detection, lost reasons, CRM analytics. |
| 2 | **Customer Management** | Customer 360 v1 (profile, properties, projects, proposals, invoices, tickets) | Linked Site Visits, Work Orders, Design Approvals, Communication History, Project Progress & Payments ledger inside Customer 360 (`GET /api/customers/:id/360`). |
| 3 | **Quotation** | `Proposal` model with version tracking & approval -> invoice creation | Full Quotation lifecycle (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `SENT`, `VIEWED`, `REVISION_REQUESTED`, `ACCEPTED`, `REJECTED`, `EXPIRED`), automatic `QTN-` numbering, line items, CGST/SGST/IGST breakdown, validity date, printable PDF/view, immutable once accepted. |
| 4 | **Work Order** | Missing | Dedicated `WorkOrder`, `WorkOrderLineItem`, and `WorkOrderMilestone` generated directly from Accepted Quotations; status flow (`DRAFT -> ISSUED -> IN_PROGRESS -> ON_HOLD -> COMPLETED -> CLOSED`); customer read-only view & printable view. |
| 5 | **Design** | 2D (`TwoDStudio`) + 3D (`ThreeCanvas`) + `DesignVersion` | Formal Design Approval queue (`Design Approvals`), revision history, drawing sign-off blocking execution start until approved, plus Customer Design Sign-off. |
| 6 | **Work Execution** | Basic `Task` list/Gantt | `SiteDailyReport` (work completed, workforce count, photos, issues/delays), `QualityInspection` (checklist score, snag items, pass/fail, rectification), `ProjectChangeOrder`, Milestone acceptance & Project Handover summary. |
| 7 | **Vendors** | Shared `Vendor` model | Dedicated `VENDOR` experience (contractors/carpenters/electricians/painters), service locations, JSON rate cards, work order assignments, vendor billing & payment ledger, SLA/quality rating. |
| 8 | **Suppliers** | Merged into `Vendor` | Dedicated `SUPPLIER` experience (plywood, laminates, hardware, lighting), supplier SKU product catalog, lead times, MOQ, procurement history, supplier payments. |
| 9 | **Labours** | Missing | Complete `LabourWorker` registry (skilled/semi-skilled/helper), daily `LabourAttendance` (check-in/out, overtime, site/project), `LabourAssignment`, `LabourPayment` (wages, advances, net payout). |
| 10 | **Inventory, Finance & Navigation** | Basic `PurchaseOrder` + `Invoice` + `Expense` | `PurchaseRequest` approval -> `PurchaseOrder` -> `GoodsReceiptNote` -> `InventoryTransaction` & `MaterialIssue` (zero negative stock enforcement), `VendorPayment` / Supplier / Labour ledgers, Project Profitability & 9 Management Reports, and full Section 12 Grouped Admin Sidebar + 13 RBAC roles. |

### Phased Execution Plan
- **Phase 1:** Audit & Architecture Plan (`docs/PROJECT_AUDIT.md`, `docs/IMPLEMENTATION_PROGRESS.md`)
- **Phase 2:** Prisma Schema & Postgres sync + Seed expansion + Modular CRM (`crmRoutes.js`), Follow-Ups, Site Visits & Enhanced Customer 360
- **Phase 3:** Quotations (CGST/SGST/IGST & lifecycle) + Work Order Management (`workOrderRoutes.js`)
- **Phase 4:** Dedicated Vendors, Suppliers (`partnerRoutes.js`) & Labour Management (`labourRoutes.js`)
- **Phase 5:** Site Work Execution, DPR, Quality Checks (`executionRoutes.js`) + Purchase Requests, GRN & Inventory Transactions (`inventoryRoutes.js`)
- **Phase 6:** Multi-ledger Finance, Profitability & Management Analytics (`financeReportRoutes.js`), Employees directory & Full Grouped Admin Navigation + Customer Isolation
- **Phase 7:** Full 22-Step End-to-End Integration Tests, Render Production Build, Live Browser Verification & Git Push (`main`)
