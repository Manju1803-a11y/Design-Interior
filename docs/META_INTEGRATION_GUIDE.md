# DEZINE STREET — Meta Lead Ads Integration, Setup & Deployment Guide

## 1. Architecture Overview
- **Frontend:** `frontend/src/components/MetaImportModal.jsx` integrated into `frontend/src/pages/CrmPages.jsx` (`Import from Meta` button beside `Add Lead` in Leads Pipeline).
- **Backend:**
  - `backend/src/utils/metaCrypto.js`: AES-256-GCM token encryption at rest (`META_ENCRYPTION_KEY`), HMAC-SHA256 OAuth CSRF `state` signing/verification, and `X-Hub-Signature-256` webhook signature verification using raw request bytes (`req.rawBody`).
  - `backend/src/services/metaGraphService.js`: Meta Graph API `v22.0` client with AbortController timeout, exponential backoff retry (`429`/`5xx`), paginated `/leads` retrieval, dynamic Instant Form `field_data` mapping, and Sandbox Demo catalog.
  - `backend/src/routes/metaRoutes.js`: OAuth lifecycle, Page webhook subscriptions, Field Mapping persistence, Preview & Duplicate review, Transactional Import, Sync History, Safe Retry, CSV Error Export, and Privacy Deletion.
- **Database (`schema.prisma` & `schema.postgres.prisma`):**
  - Extended `Lead` with `sourcePlatform`, `metaLeadId`, `metaPageId`, `metaFormId`, `metaAdId`, `metaCampaignId`, `metaCreatedAt`, `importStatus`, `importedAt`, `businessScope`, and `@@unique([businessScope, metaLeadId])`.
  - Added `MetaIntegration`, `MetaPage`, `MetaLeadSource`, `MetaFieldMapping`, and `MetaSyncLog`.

## 2. Environment Variables Required on Render
Add the following in **Render Dashboard → Service → Environment**:
```env
META_APP_ID=<your_meta_app_id>
META_APP_SECRET=<your_meta_app_secret>
META_REDIRECT_URI=https://dezinestreetstudiollp-1.onrender.com/api/meta/oauth/callback
META_WEBHOOK_VERIFY_TOKEN=<random_verify_token>
META_GRAPH_API_VERSION=v22.0
META_ENCRYPTION_KEY=<32+_char_random_secret>
```

## 3. Meta Developer App & Webhook Setup
1. Create or open your Meta App (`Business` type) at `developers.facebook.com`.
2. Add **Facebook Login for Business** and **Webhooks** products.
3. Under **Facebook Login → Settings → Valid OAuth Redirect URIs**, add:
   `https://dezinestreetstudiollp-1.onrender.com/api/meta/oauth/callback`
4. Under **Webhooks → Page**, set:
   - **Callback URL:** `https://dezinestreetstudiollp-1.onrender.com/api/meta/webhook`
   - **Verify Token:** Same value as `META_WEBHOOK_VERIFY_TOKEN`
   - Subscribe to the `leadgen` field.
5. In **Meta Business Suite → Settings → Integrations → Lead Access**, assign Lead Access permissions for your Facebook Pages and App.
6. Request App Review for `leads_retrieval`, `pages_read_engagement`, `pages_manage_ads`, `ads_management`, and `pages_manage_metadata` before switching the Meta App to Live Mode.

## 4. API Endpoints
- `GET /api/meta/webhook` — Meta webhook verification challenge
- `POST /api/meta/webhook` — Signed `X-Hub-Signature-256` real-time `leadgen` webhook receiver
- `GET /api/meta/status` — Sanitized connection status, Pages, IG accounts & permissions
- `POST /api/meta/oauth/start` — Initiates OAuth URL or Sandbox Demo mode
- `GET /api/meta/oauth/callback` — Exchanges code for long-lived encrypted token
- `POST /api/meta/disconnect` — Revokes stored tokens and disconnects integration
- `POST /api/meta/pages/:pageId/subscribe` — Subscribes Page to `leadgen` webhook
- `GET /api/meta/mappings` & `PUT /api/meta/mappings` — Dynamic Meta-to-CRM field mapping
- `POST /api/meta/leads/preview` — Paginated lead preview with duplicate detection
- `POST /api/meta/leads/import` — Transactional lead import (`SKIP`, `CREATE_NEW`, `UPDATE_EXISTING`)
- `GET /api/meta/history` — Import & webhook sync history logs
- `POST /api/meta/history/:logId/retry` — Safe retry for failed records
- `GET /api/meta/history/:logId/errors` — CSV error report download
- `POST /api/meta/privacy/delete-contact` — Anonymizes lead PII on privacy deletion request
