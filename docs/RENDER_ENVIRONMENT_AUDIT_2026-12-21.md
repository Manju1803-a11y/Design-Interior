# Render Environment Configuration & Deployment Audit Report

**Date:** 2026-12-21  
**Application:** DezineStreetStudio — AI-Powered 3D Interior Design & Estimation ERP  
**Repository:** https://github.com/Manju1803-a11y/Design-Interior

---

## 1. Root Cause of Original Render Deployment Failure

1. **Build succeeded** (`yarn install && yarn build` completed Prisma generation, schema sync, and Vite production build in 20.83s).
2. **Startup failed immediately** during `yarn start` (`node backend/src/server.js`) with:
   ```text
   Error: [FATAL] JWT_SECRET environment variable (minimum 24 characters) must be configured in production.
   ```
3. **Why:** Render sets `NODE_ENV=production` automatically on Node web services, and the service was created as a manual Web Service without configuring `JWT_SECRET` in Render Dashboard → Environment Variables.
4. **Additional hardening gaps identified & fixed:**
   - Scattered `process.env` reads across 10+ backend modules (now centralized in `backend/src/config/env.js`).
   - `ENABLE_DEMO_SEED` previously auto-seeded in non-production even when explicitly set to `"false"` (now strictly parsed as boolean, defaulting to `false`).
   - `META_ENCRYPTION_KEY` was not checked gracefully in Meta routes before attempting encryption in production (now returns clean HTTP `503` if missing, while leaving the rest of the app unaffected when Meta is disabled).
   - `GET /health` previously did not verify real database connectivity or expose safe non-secret configuration status (upgraded and exposed at both `GET /api/health` and `GET /health` with HTTP `503` on DB failure).
   - Server binding now explicitly binds to `0.0.0.0:$PORT` with graceful `SIGTERM`/`SIGINT` shutdown.
   - CORS now supports `CLIENT_ORIGIN`, `CORS_ORIGIN`, and `RENDER_EXTERNAL_URL`.
   - OpenAI and Gemini provider selection is now centralized (`AI_PROVIDER=auto|openai|gemini|local`) with timeout and rate-limit handling, and non-AI features continue working when neither key is set.

---

## 2. Complete Environment Variable Inventory

### Backend Variables

| Variable | Requirement | Default | Purpose |
|---|---|---|---|
| `JWT_SECRET` | **Required in production** (min 24 chars, 32+ recommended) | None in prod | Signs & verifies authentication JWTs |
| `DATABASE_URL` | **Required for persistent prod** (Render PostgreSQL URL) | `file:./dev.db` | Prisma database connection (PostgreSQL in prod, SQLite local) |
| `NODE_ENV` | Render-managed (`production`) | `development` | Enables production security guards, CSP, strict CORS |
| `PORT` | Render-managed | `4000` | Backend HTTP listening port |
| `HOST` | Optional | `0.0.0.0` | Network interface bind address |
| `CLIENT_ORIGIN` | Recommended in production | `""` | Comma-separated allowed frontend origins for CORS |
| `CORS_ORIGIN` | Optional alias of `CLIENT_ORIGIN` | `""` | Merged with `CLIENT_ORIGIN` and `RENDER_EXTERNAL_URL` |
| `RENDER_EXTERNAL_URL` | Render-managed automatically | `""` | Automatically permitted for same-origin CORS on Render |
| `ENABLE_DEMO_SEED` | Optional (`true` / `false`) | `false` | Controls idempotent demo data seeding; MUST be `false` in real prod |
| `ALLOW_SQLITE_PROD` | Optional (`true` / `false`) | `false` | Silences SQLite warning if temporarily running without Postgres |
| `META_ENCRYPTION_KEY` | **Required if Meta enabled** (min 16 chars, 32+ recommended) | None in prod | AES-256-GCM key (`sha256` derived) for encrypting Meta tokens |
| `META_APP_ID` | Optional (Meta Lead Ads) | `""` | Meta App ID for OAuth |
| `META_APP_SECRET` | Optional (Meta Lead Ads) | `""` | Meta App Secret for OAuth & webhook HMAC verification |
| `META_REDIRECT_URI` | Optional (Meta Lead Ads) | `""` | OAuth callback URL (`https://<domain>/api/meta/oauth/callback`) |
| `META_WEBHOOK_VERIFY_TOKEN` | Optional (Meta Lead Ads) | `""` | Webhook challenge verification token |
| `META_GRAPH_API_VERSION` | Optional | `v22.0` | Meta Graph API version |
| `AI_PROVIDER` | Optional (`auto` / `openai` / `gemini` / `local`) | `auto` | Explicit AI chat provider selection |
| `OPENAI_API_KEY` | Optional (server-side only) | `""` | Enables OpenAI chat & tool calling |
| `OPENAI_MODEL` | Optional | `gpt-4o-mini` | OpenAI chat model |
| `OPENAI_TIMEOUT_MS` | Optional | `30000` | OpenAI HTTP timeout in ms |
| `GEMINI_API_KEY` | Optional (server-side only; `GOOGLE_API_KEY` alias supported) | `""` | Enables Gemini chat, floor-plan vision, and embeddings |
| `GEMINI_MODEL` | Optional | `gemini-4-hydrogen` | Gemini chat model |
| `GEMINI_VISION_MODEL` | Optional | `gemini-4-hydrogen` | Gemini floor-plan vision model |
| `GEMINI_EMBEDDING_MODEL` | Optional | `gemini-embedding-001` | Gemini knowledge embedding model |
| `GEMINI_TIMEOUT_MS` | Optional | `30000` | Gemini API timeout in ms |
| `DISABLE_GEMINI_VISION` | Optional (`true` / `false`) | `false` | Disables Gemini vision OCR calls |
| `RAZORPAY_KEY_ID` | Optional | `""` | Razorpay payment gateway key ID |
| `RAZORPAY_KEY_SECRET` | Optional | `""` | Razorpay payment signature verification secret |
| `RAZORPAY_WEBHOOK_SECRET` | Optional | `""` | Razorpay webhook HMAC secret |
| `PAYMENT_SANDBOX_SECRET` | Optional (dev/test) | `""` | Sandbox payment verification secret |
| `LOGIN_RATE_LIMIT_MAX` | Optional | `25` (prod) | Max login attempts per 15 min window |
| `RESET_RATE_LIMIT_MAX` | Optional | `10` (prod) | Max password reset requests per 15 min window |
| `ENQUIRY_RATE_LIMIT_MAX` | Optional | `25` (prod) | Max public enquiries per 15 min window |
| `AI_RATE_LIMIT_MAX` | Optional | `25` | Max AI chat requests per window |

### Frontend Variables (Public / Build-Time Only)

| Variable | Requirement | Default | Purpose |
|---|---|---|---|
| `VITE_API_URL` | Optional | `""` in production (same-origin), `http://localhost:4000` in dev | API base URL (leave unset when Express serves `frontend/dist` on Render) |

> **Security Check:** Zero backend secrets (`JWT_SECRET`, `META_ENCRYPTION_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `DATABASE_URL`) are referenced in `frontend/src/`.

---

## 3. Render Dashboard Configuration Checklist

### Build & Start Commands
- **Root Directory:** *(leave blank / repo root)*
- **Build Command:** `npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`

### Required Environment Variables in Render Dashboard
1. `JWT_SECRET` — generate a random 32+ character string.
2. `DATABASE_URL` — attach a Render PostgreSQL database and paste its **Internal Database URL** (recommended for persistent production data).
3. `CLIENT_ORIGIN` — your live Render URL, e.g. `https://<your-service>.onrender.com`.
4. `ENABLE_DEMO_SEED` — `false` for production (`true` only if you intentionally want initial demo data seeded on an empty DB).

### Optional Environment Variables in Render Dashboard
5. `META_ENCRYPTION_KEY` — 32+ character random string (required only if enabling Meta Lead Ads).
6. `OPENAI_API_KEY` — OpenAI API key (optional).
7. `GEMINI_API_KEY` — Google Gemini API key (optional).
8. `AI_PROVIDER` — `auto`, `openai`, `gemini`, or `local` (optional, defaults to `auto`).
