# DEZINE STREET STUDIO LLP — Production Deployment Guide (Render + PostgreSQL)

**Target Platform:** Render Web Service + Render Managed PostgreSQL (`render.yaml`)  

---

## 1. Pre-Deployment Checklist & Secrets Configuration
Configure these **Environment Variables** in Render Dashboard (**Service → Environment**):

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | Yes | `production` |
| `DATABASE_URL` | Yes | PostgreSQL connection string (`postgresql://...`) from Render Managed PostgreSQL (`dezinestreet-db`) |
| `JWT_SECRET` | Yes | Minimum 24+ random characters (server fails fast if missing in production) |
| `META_ENCRYPTION_KEY` | Yes | Minimum 16+ random characters (independent of `JWT_SECRET`) |
| `META_WEBHOOK_VERIFY_TOKEN` | Yes (if Meta enabled) | Random verification secret for `/api/meta/webhook` |
| `CLIENT_ORIGIN` | Yes | `https://dezinestreetstudiollp-1.onrender.com` |
| `RAZORPAY_KEY_ID` | Yes (for live payments) | Razorpay Live/Test Key ID |
| `RAZORPAY_KEY_SECRET` | Yes (for live payments) | Razorpay Key Secret (server-side HMAC only) |
| `RAZORPAY_WEBHOOK_SECRET` | Yes (for webhooks) | Razorpay Webhook Secret for `/api/payments/razorpay/webhook` |
| `ENABLE_DEMO_SEED` | Optional | Leave `false` in production |

## 2. Database Backup & Migration Procedure
1. **Backup Before Schema Changes:**
   ```bash
   pg_dump "$DATABASE_URL" > backup_pre_migration_$(date +%Y%m%d).sql
   ```
2. **Switch Schema & Run Safe Migrations:**
   `backend/scripts/prepare-db.js` automatically copies `schema.postgres.prisma` -> `schema.prisma` when `DATABASE_URL` starts with `postgres://` or `postgresql://`, runs `npx prisma generate`, and runs `npx prisma migrate deploy` (if `prisma/migrations` exists) or safe `npx prisma db push` **without `--accept-data-loss`**.
3. **Never** execute `prisma db push --accept-data-loss` against production.

## 3. Running Locally (Development Mode)
```bash
npm run build
# In backend/.env set DATABASE_URL="file:./dev.db" and PAYMENT_SANDBOX_SECRET="dev_secret"
npm start
```
And run the full automated test suite:
```bash
npm test
```

## 4. Private Storage Note on Render
- Private project documents are written to `backend/private_uploads/` and streamed exclusively through `GET /api/documents/:docId/download`.
- On Render's free tier, local disk is ephemeral across restarts; attach a **Render Persistent Disk** mounted at `/opt/render/project/src/backend/private_uploads` (or configure S3-compatible object storage) for durable production file retention.
