# DEZINE STREET STUDIO LLP — Full-Stack Bug Fix Report

**Date:** 2026-12-08  

| # | Bug / Defect Identified | Affected File(s) | Root Cause | Implemented Fix |
|---|---|---|---|---|
| 1 | **Password Reset API Contract Mismatch** | `frontend/src/pages/PublicWebsite.jsx`, `backend/src/server.js` | Frontend `confirmReset` sent `{ email, resetToken, newPassword }`, whereas backend `POST /api/auth/reset-password` validated `{ email, token, newPassword }`, causing `400` errors on reset submission. | Updated `PublicWebsite.jsx` to send `{ email, token, newPassword }` and normalized backend `req.body.token || req.body.resetToken` cleanly. |
| 2 | **Login Permissions Dropped on PublicWebsite Auth** | `frontend/src/pages/PublicWebsite.jsx` | `submitAuth` invoked `onAuthSuccess(json.token, json.user)` without forwarding `json.permissions`, delaying dynamic RBAC sidebar filtering until `/api/auth/me` returned. | Updated `submitAuth` to call `onAuthSuccess(json.token, json.user, json.permissions)`. |
| 3 | **Customer Portal Logout Didn't Invalidate Server Token** | `frontend/src/App.jsx`, `backend/src/server.js` | Clicking Logout only ran `localStorage.clear()`, leaving the JWT valid until expiry if captured. | Added `POST /api/auth/logout` incrementing `tokenVersion` and revoking `UserSession`, invoked by `App.jsx` `handleLogout()`. |
| 4 | **`CLIENT` Accounts Bypassed `CUSTOMER` Isolation Checks** | `backend/src/server.js`, `executionRoutes.js`, `workOrderRoutes.js`, `engineeringRoutes.js` | Endpoints checked `req.user.role === 'CUSTOMER'` directly while RBAC also supports `CLIENT`. | Replaced direct string checks with `isCustomerRole(req.user.role)`. |
| 5 | **Unsafe `--accept-data-loss` on Production Build** | `backend/scripts/prepare-db.js` | `prepare-db.js` executed `npx prisma db push --accept-data-loss` unconditionally. | Removed `--accept-data-loss`; uses `npx prisma migrate deploy` when migrations exist in production and safe `npx prisma db push` otherwise. |
| 6 | **Demo Seed Running Unconditionally in Production** | `backend/src/server.js` | `seedIfEmpty()` auto-seeded `Password123!` demo accounts on any empty production database. | Gated automatic demo seeding strictly to non-production (`NODE_ENV !== 'production'`) or explicit `ENABLE_DEMO_SEED=true`. |
