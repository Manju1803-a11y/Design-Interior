# DEZINE STREET STUDIO LLP — Master System Architecture

**Application:** INTERIO360 Enterprise Interior Design, 3D Visualization, Labour, BOM, BOQ & Project Costing ERP  
**Repository:** `https://github.com/rsrtechec-source/DezineStreetStudioLLP`  
**Stack:** React 18 + Vite + Three.js (Frontend) · Node.js + Express + Zod + ExcelJS (Backend) · Prisma ORM + SQLite (dev) / PostgreSQL (prod)

---

## 1. High-Level Modular Architecture

```
+-------------------------------------------------------------------------+
|                    FRONTEND (React 18 + Vite + Three.js)                |
|  PublicWebsite | AuthPages (/auth, /login, /admin/login)                |
|  AdminDashboard | CustomerDashboard | ProjectWorkspace                  |
|  2D Studio (TwoDStudio) <-> 3D PBR Studio (ThreeCanvas + Material Panel)|
|  CRM & Site Visits | BOQ/BOM & Costing | Quotations & Work Orders       |
|  Vendors & Suppliers | Labour & Payroll | DPR & QC | Procurement & GRN  |
|  Finance Suite | 9 Management Reports | Excel Export Centre             |
+------------------------------------+------------------------------------+
                                     | REST API (JWT + RBAC + Zod)
+------------------------------------v------------------------------------+
|                       BACKEND (Node.js + Express)                       |
|  Middleware: auth(roles), accessibleProject(projectId, user), recordAudit|
|  Routers:                                                               |
|   - server.js (Auth, Dashboard, Projects, Rooms, Designs, Materials)    |
|   - crmRoutes.js (Leads Pipeline, Follow-ups, Site Visits, Analytics)   |
|   - workOrderRoutes.js (GST Quotations, Work Orders, Milestones)        |
|   - partnerRoutes.js (Vendors, Suppliers, Rate Cards, Payments)         |
|   - labourRoutes.js (Workers, Attendance, Allocation, Payroll, Req/Logs)|
|   - executionRoutes.js (Design Approvals, DPR, Quality, Change Orders)  |
|   - inventoryRoutes.js (PR -> PO -> GRN -> Stock Issue/Return)          |
|   - financeReportRoutes.js (Ledgers, Costing, 9 BI Reports, Employees)  |
|   - engineeringRoutes.js (3D Components, Qty Engine, BOM/BOQ, ExcelJS)  |
|  Services:                                                              |
|   - quantityEngine.js (Geometry-based 3D component & room breakdown)    |
|   - estimationEngine.js (BOM, BOQ, wastage, cutting & rate history)     |
|   - costingEngine.js (Central Estimate vs Actual & GST engine)          |
|   - excelExportService.js (12-Sheet Styled Formula XLSX via ExcelJS)    |
+------------------------------------+------------------------------------+
                                     | Prisma ORM
+------------------------------------v------------------------------------+
|              DATABASE (SQLite Dev / PostgreSQL Production)              |
|  34 Relational Models with Foreign Keys, Indexes & Audit Trail          |
+-------------------------------------------------------------------------+
```

## 2. Audit Findings Resolved in This Upgrade
1. **3D Studio & Material Assignment:** `ThreeCanvas.jsx` previously used static canvas grid lines and flat colors without interactive component click selection, PBR material textures (wood grain, marble veining, matte laminate, fabric, tile), thickness adjustment, or direct 3D-to-Material Catalogue assignment.
2. **Geometry Quantity Engine:** `estimationEngine.js` previously calculated room-level surfaces and basic furniture counts; upgraded with true component geometry breakdowns for Wardrobes (external panels, partitions, shelves, shutters, back panels, laminate, edge banding, hinges, channels, handles, adhesive, labour), Kitchens, False Ceilings, Flooring, Painting, and Electrical points.
3. **Material Rate History & Immutable Quotations:** Added `MaterialRateHistory`, `BOMItem`, `BOQItem`, and `CostRevision` so catalogue price changes never mutate previously approved quotations or BOQs.
4. **Labour-to-Costing Integration:** Connected `LabourRequirement`, `LabourWorkLog`, and `LabourRateCard` to existing `LabourWorker`, `LabourAttendance`, `LabourAssignment`, and `LabourPayment` with strict Estimate-vs-Actual accounting (preventing double-counting).
5. **Genuine XLSX Generation:** Added `ExcelJS` 12-sheet workbook generation (`POST /api/projects/:id/export/excel`) with merged styled headers, INR formatting, and `SUM` formulas.
