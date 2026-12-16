# DezineStreetStudio ERP — AI Interior Design & Estimation Platform Deployment Guide

## 1. Environment Variables (Production / Render)

Configure the following environment variables in Render (or your production `.env`):

```env
NODE_ENV=production
PORT=4000
DATABASE_URL="postgresql://<user>:<password>@<host>:5432/interior_erp?schema=public"
JWT_SECRET="<minimum-32-char-cryptographic-random-secret>"
CLIENT_ORIGIN="https://your-studio-domain.onrender.com"
ENABLE_DEMO_SEED=false

# OpenAI (assistant chat and project tool calling; leave key blank for the local assistant)
OPENAI_API_KEY="<your-openai-api-key>"
OPENAI_MODEL="gpt-4o-mini"
AI_RATE_LIMIT_MAX=25

# Gemini (floor plan vision, document embeddings and design enrichment)
GEMINI_API_KEY="<your-google-ai-studio-gemini-api-key>"
GEMINI_MODEL="gemini-4-hydrogen"
GEMINI_VISION_MODEL="gemini-4-hydrogen"
GEMINI_EMBEDDING_MODEL="gemini-embedding-001"
```

Store API keys only in the backend environment, never in the frontend or source control. OpenAI receives chat messages, bounded history, authorized project context, retrieved document excerpts and requested calculation results. When Gemini is configured, document search queries may also be sent to Google for embeddings. A configured OpenAI failure returns an error; it does not silently switch providers.

## 2. Build & Database Migration Commands

```bash
# Install dependencies, sync Prisma schema (SQLite locally or PostgreSQL in production), and build frontend
npm run build

# Start production server (serves both Express REST API and built React Vite frontend from frontend/dist)
npm start
```

For PostgreSQL production deployments, `backend/scripts/prepare-db.js` automatically switches to `backend/prisma/schema.postgres.prisma` (which includes all new models: `UploadedWorkbook`, `WorkbookSheet`, `FloorPlan`, `FloorPlanRoom`, `FurnitureAsset`, `ProjectApproval`, and extended `DesignVersion`, `BOMItem`, `BOQItem` columns).

## 3. Health Check & Verification

- **Health Endpoint**: `GET /health` → `{ "status": "ok", "service": "aura-interiors-api" }`
- **Automated Test Suite**: `npm test --prefix backend`
- **Frontend Production Build**: `npm run build --prefix frontend`
