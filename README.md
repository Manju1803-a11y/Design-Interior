# DezineStreetStudio — AI-Powered 3D Interior Design & Estimation ERP

A full-stack AI-powered interior design, interactive 2D/3D visualization, cinematic walkthrough, and project estimation ERP built with **React 18 + Vite + Bootstrap 5 + Three.js**, **Node.js + Express**, **Prisma (SQLite / PostgreSQL)**, **ExcelJS**, **PDFKit**, and **OpenAI / Gemini API** integrations.

## Core Modules

1. **AI Interior Design Dashboard & Customer Portal** — Executive 10-KPI dashboard, CRM leads, customer 360, dynamic room workspace, design approvals, and role-based access control (18 roles).
2. **AI Interior Design Chatbot & Live 2D/3D Scene Modifier** — Understands natural-language design instructions (e.g., *"Change the wall colour to beige"*, *"Replace the existing sofa with an L-shaped sofa"*, *"Add wooden flooring"*, *"Add a false ceiling with LED strip lighting"*), mutates the saved `DesignVersion` in Prisma, preserves version history for Undo, recalculates BOM/BOQ/Costing, and delivers inline downloadable **PDFs**, **12-Sheet Excel workbooks**, and **3D Images**.
3. **Floor Plan Upload & AI Recognition** — Upload JPG, PNG, PDF, DXF/DWG, and Excel measurement workbooks; extract rooms with confidence scores, manually verify dimensions (mm/ft), and enforce a designer approval gate before costing.
4. **Interactive 2D Floor Plan Editor & Real-Time Three.js 3D Engine** — Drag-and-drop furniture, walls, doors, windows, columns, PBR textures, GLB/GLTF model import, Walls/Ceiling/Exploded toggles, and real-time 2D ↔ 3D sync.
5. **Cinematic 3D Walkthrough & Interior Animations** — Play/Pause/Stop camera paths (`Orbital Showcase`, `Room Walkthrough`, `360° Panorama`, `Architectural Fly-In`), speed control, animated room construction, staggered furniture placement, Before/After toggle, Day/Night lighting, Full-Screen mode, PNG screenshots, and **WebM walkthrough video recording**.
6. **14 Interior Design Styles** — Modern, Contemporary, Minimalist, Scandinavian, Japandi, Luxury, Classic, Modern Classic, Industrial, Bohemian, Art Deco, Traditional Indian, Organic Modern, and Coastal.
7. **Independent Q1 (Standard), Q2 (Premium), Q3 (Luxury) Costing Engine** — Independently computed from distinct material SKUs, hardware systems, and trade labour rates (no flat multipliers), with side-by-side comparison, traceable BOM/BOQ formulas, 12-sheet ExcelJS export, and 9 PDF report types.

## Local Setup & Startup

```bash
# 1. Install backend & frontend dependencies, sync database, and build frontend
npm run build

# 2. Start the unified server (serves API + built React app on http://localhost:4000)
npm start
```

### Environment Variables (`backend/.env`)

```env
DATABASE_URL="file:./dev.db"              # Use PostgreSQL URL in production
PORT=4000
NODE_ENV=development
JWT_SECRET="minimum-24-char-random-secret" # Required in production
CLIENT_ORIGIN="http://localhost:4000"
ENABLE_DEMO_SEED=true                     # Set false in real production
OPENAI_API_KEY=""                         # Optional: enables live OpenAI tool-calling chat
GEMINI_API_KEY=""                         # Optional: enables Gemini Vision floor-plan OCR & embeddings
```

## Automated Testing

```bash
# Ensure server is running on http://localhost:4000, then run:
npm test --prefix backend

# Run Master Prompt QA suite specifically:
node --test backend/tests/master_platform_qa.test.js backend/tests/ai_platform_upgrade.test.js
```

## Render Production Deployment

- Blueprint file: [render.yaml](./render.yaml) (`buildCommand: npm run build`, `startCommand: npm start`, `healthCheckPath: /health`).
- Set `JWT_SECRET`, `DATABASE_URL` (Render PostgreSQL), `CLIENT_ORIGIN`, and optionally `OPENAI_API_KEY` / `GEMINI_API_KEY` in the Render Dashboard Environment tab.
