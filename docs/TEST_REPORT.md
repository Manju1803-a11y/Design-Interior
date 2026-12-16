# QA & Test Report — DEZINE STREET STUDIO LLP ERP

**Test Date:** 2026-12-14  
**Environment:** Local staging & synced workspace (`node --test`, `vite build`, live Express + SQLite/Prisma E2E at `http://127.0.0.1:4196`).

---

## 1. Automated Backend Integration, Security & QA Regression Suite (`node --test`)

| Test Suite | Tests | Passed | Failed | Coverage |
|---|---:|---:|---:|---|
| `tests/api.test.js` | 23 | 23 | 0 | Auth, CRM, Projects, BOQ/BOM, Quotes, Work Orders, Procurement, Labour, Execution, Excel 12-sheet export |
| `tests/meta.test.js` | 6 | 6 | 0 | Meta Lead Ads AES-256-GCM encryption, webhook HMAC, OAuth state, import deduplication |
| `tests/qa_analytics_3d.test.js` | 5 | 5 | 0 | `Setup`, `QA-01` Command Center/Analytics KPIs & 7 charts, `QA-02` Date boundaries & no-store cache, `QA-03` 3D Room/Furniture/Texture Rotation/Object X-Y-Z Rotation/PBR Save & Reload persistence, `QA-04` API validation & RBAC |
| `tests/rbac.test.js` | 8 | 8 | 0 | Role permissions, tenant isolation, privilege escalation blocks, session revocation |
| `tests/security.test.js` | 6 | 6 | 0 | Upload allowlist/magic bytes, JWT expiry, `CLIENT` parity, Private Document Vault, Razorpay HMAC & concurrency, Password reset & rate limiting |
| `tests/sheets.test.js` | 5 | 5 | 0 | CRM Excel (`.xlsx`), Google Sheets CSV import, multi-format import, export |
| **Total (including subtests)** | **59** | **59** | **0** | **100% passing (17.4s)** |

---

## 2. Frontend Production Build (`Vite`)

- **Command:** `npm run build --prefix frontend`
- **Result:** Exit `0` (`✓ 2226 modules transformed`, built in `6.37s`, `0` errors)

---

## 3. Live Browser E2E QA Verification (`http://127.0.0.1:4196`)

| Area Verified | Status | Observed Evidence |
|---|---|---|
| Admin Login & Sidebar Navigation | PASS | Logged in as `SUPER ADMIN`, verified Command Center KPIs & date buttons, verified `Leads Pipeline` (`nav-leads`) & `Analytics` (`nav-analytics`) |
| Unified Analytics & 7 Charts + Date Boundary Filter | PASS | All 7 charts rendered (`Lead Funnel`, `Revenue Trends`, `Project Progress`, `Customer Acquisition`, `Material Consumption`, `Budget vs Actual`, `Work Order Status`); `2099-01-01`–`2099-01-31` returned exact `0` KPIs & clean empty states; `All Time` restored full dataset |
| 3D Studio: Room, Furniture CRUD, Move, Resize | PASS | Created `QA Suite 3D` (`20×15×11`), resized to `22×16×12`, added 4 furniture items, duplicated (`5`) & deleted (`4`), moved (`3, 2.5`) & resized (`8×2×8`) |
| 3D Studio: Material Catalogue, Independent Texture Rotation (`0°`–`360°`), Object `X/Y/Z` Rotation & Full PBR | PASS | Assigned catalogue material; cycled `0°/45°/90°/180°/270°/360°` -> `45°` independently of Sofa (`0°`); set Wardrobe `X=15°, Y=90°, Z=30°` with Sofa (`0/0/0`) & room unrotated; verified Roughness `0.25`, Metalness `0.6`, Bump `0.7`, Scale `2.5`, Opacity `0.85`, Normal Map `true`, Base Colour `#3b5b6d` |
| 3D Studio: Camera Presets & PNG Export | PASS | Verified `Perspective`, `Top`, `Front`, `Side`, `Walkthrough`, `Zoom In`, `Reset View`; Export PNG downloaded `QA_Suite_3D_3D_PBR_Render.png` (`280,968` bytes) |
| Save & Sync -> Full Browser Reload Persistence | PASS | Saved (`201` designs + `200` components/sync), reloaded page, reopened `3D Visualization`: `QA Suite 3D (22×16×12′)`, all 4 objects, Wardrobe `X/Y/Z` rotations, `45°` texture rotation, and all PBR sliders restored identically |
| Responsive UI (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`) & Sidebar Logout | PASS | Zero horizontal overflow across all 3 breakpoints; mobile sidebar drawer opened cleanly above `DEZINE AI`; footer `Sign out` (`sidebar-signout-btn`) logged out to `/admin/login`; `0` HTTP `>= 400` errors |
