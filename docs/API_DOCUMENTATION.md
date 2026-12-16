# DEZINE STREET — Enterprise API Documentation

All protected endpoints require `Authorization: Bearer <JWT>`. Customer tokens are strictly isolated (`403 Forbidden`) from internal CRM, Vendor, Supplier, Labour, Procurement, Costing, and Management Report APIs.

## 1. Authentication & Security
- `POST /api/auth/login` (`portal: 'customer' | 'admin'`, `email`, `password`, `rememberMe`)
- `POST /api/auth/register` (Customer registration)
- `POST /api/auth/forgot-password` / `POST /api/auth/reset-password`
- `GET /api/auth/me`

## 2. Design, 3D Components & Material Engine
- `GET /api/materials` — Full catalogue with finishes, texture metadata, stock & supplier
- `POST /api/materials` / `PUT /api/materials/:id` — Admin/Procurement/Estimator material & rate updates (auto-records `MaterialRateHistory`)
- `GET /api/materials/:id/rate-history` — Historical rate audit
- `GET /api/projects/:id/components` — List 3D geometry components for project
- `POST /api/projects/:id/components/sync` — Sync 2D/3D layout components, assign materials & compute geometry quantities
- `PATCH /api/components/:componentId/material` — Change 3D component material/finish/thickness & recalculate cost

## 3. Quantity, BOM, BOQ & Central Costing Engine
- `POST /api/projects/:id/calculate-quantities` — Geometry-based quantity breakdown (Wardrobe, Kitchen, Ceiling, Flooring, Painting, Electrical)
- `POST /api/projects/:id/bom/generate` — Generate structured `BOMItem` rows + views (`project`, `room`, `component`, `category`, `supplier`, `procurement`)
- `PATCH /api/bom/:bomId` — Estimator override of BOM quantity/rate
- `POST /api/projects/:id/bom/create-pr` — Generate Purchase Request from approved BOM shortfall
- `POST /api/projects/:id/boq/generate` — Generate structured `BOQItem` rows (Material + Labour + Equipment + Transport + GST)
- `PATCH /api/boq/:boqId` — Estimator edit (blocked `409` if revision is locked/approved)
- `POST /api/boq/:projectId/lock` — Lock approved BOQ revision
- `GET /api/projects/:id/costing` — Central Project Costing Summary (Estimate vs Actual, Gross Profit, Margin %, CGST/SGST/IGST)

## 4. Genuine 12-Sheet Excel Export
- `POST /api/projects/:id/export/excel` — Streams `.xlsx` workbook (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`) with 12 formula-driven sheets and logs `ExcelExportLog`.

## 5. Labour, Procurement, Execution & Finance
- `GET/POST /api/labour/workers`, `/api/labour/attendance`, `/api/labour/assignments`, `/api/labour/payments`, `/api/labour/requirements/:projectId`, `/api/labour/cost-comparison/:projectId`
- `GET/POST /api/crm/leads`, `/api/crm/follow-ups`, `/api/crm/site-visits`, `/api/crm/analytics`
- `GET/POST /api/quotations`, `/api/work-orders`, `/api/work-orders/from-proposal/:proposalId`
- `GET/POST /api/partners/vendors`, `/api/partners/suppliers`, `/api/partners/payments`
- `GET/POST /api/inventory/purchase-requests`, `/api/inventory/grn`, `/api/inventory/issue`, `/api/inventory/transactions`
- `GET/POST /api/execution/daily-reports`, `/api/execution/quality-checks`, `/api/execution/change-orders`, `/api/execution/handover/:projectId`
- `GET /api/finance/summary`, `GET /api/reports/overview`

## DEZINE STREET AI Assistant & RAG Knowledge Base
- `POST /api/ai/chat` — Authenticated, rate-limited conversational AI endpoint with RAG retrieval & source citations.
  - Body: `{ "message": string (1..2000 chars), "projectId"?: string, "sessionId"?: string }`
  - Response: `{ "reply": string, "sessionId": string, "title": string, "provider": string, "model": string, "toolCalls": [...], "sources": [...] }`
  - Uses OpenAI when `OPENAI_API_KEY` is configured, otherwise the local engine. A configured provider failure returns 502 (or 504 on timeout). Authorized project context and retrieved excerpts are sent to OpenAI.
- `GET /api/ai/sessions` & `GET /api/ai/sessions/:id` — Owner-restricted `ChatSession` conversation history.
- `POST /api/ai/documents/upload` — Upload `.xlsx`, `.xls`, `.csv`, `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp` into private knowledge storage and run extraction/chunking pipeline.
- `POST /api/ai/documents/:id/process` — Process or retry extraction for a knowledge document.
- `GET /api/ai/documents` — List RBAC-scoped knowledge documents (`UPLOADED`, `PROCESSING`, `NEEDS_REVIEW`, `INDEXED`, `FAILED`).
- `GET /api/ai/documents/:id/status` & `GET /api/ai/documents/:id/preview` — Inspect processing status, extracted structured data, warnings, and indexed chunks.
- `POST /api/ai/documents/:id/confirm-project` — Confirm project association or approve document for the anonymised shared design library.
- `DELETE /api/ai/documents/:id` — Admin-only document removal.
- `POST /api/ai/floorplan/analyse` — Analyse floor plan image and optionally persist human-verified rooms into `Room`.
- `POST /api/ai/knowledge/reindex` & `POST /api/ai/knowledge/test` — Admin reindexing and RBAC-scoped retrieval testing.
- `POST /api/crm/leads/import-sheet/preview` & `POST /api/crm/leads/import-quotation/commit` — Multi-worksheet Excel/Google Sheets auto-classification, dynamic header detection, and dedicated Quotation/Lead/Customer/BOQ import workflows.
