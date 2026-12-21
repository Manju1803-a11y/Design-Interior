import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { auth, recordAudit, accessibleProject } from '../middleware/auth.js';
import { validateUploadPayload } from '../middleware/security.js';
import { prisma, STAFF_ROLES } from '../utils/roles.js';
import { analyseFloorPlan } from '../services/floorPlanAnalysisService.js';
import { extractPdfDocument } from '../services/documentExtractionService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const floorPlanUploadsDir = path.join(__dirname, '..', '..', 'private_uploads', 'floorplans');
if (!fs.existsSync(floorPlanUploadsDir)) fs.mkdirSync(floorPlanUploadsDir, { recursive: true });

const router = express.Router();
const FT_TO_MM = 304.8;
const ALLOWED_EXTS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.dwg', '.dxf']);

function inferMime(ext) {
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

async function canAccessFloorPlan(floorPlan, user, action = 'VIEW') {
  if (floorPlan.companyId !== (user.companyId || 'default')) return false;
  if (floorPlan.projectId) {
    return Boolean(await accessibleProject(floorPlan.projectId, user, 'projects', action));
  }
  return STAFF_ROLES.includes(user.role) || floorPlan.uploadedById === user.id;
}

// ── GET /api/floorplans ───────────────────────────────────────────────────────
router.get('/', auth(), async (req, res) => {
  const companyId = req.user.companyId || 'default';
  const { projectId } = req.query;
  if (projectId) {
    const acc = await accessibleProject(String(projectId), req.user, 'projects', 'VIEW');
    if (!acc) return res.status(403).json({ message: 'Access denied to project floor plans.' });
  }
  const where = {
    companyId,
    ...(projectId ? { projectId: String(projectId) } : {}),
    ...(!projectId && !STAFF_ROLES.includes(req.user.role) ? { uploadedById: req.user.id } : {})
  };
  const list = await prisma.floorPlan.findMany({
    where,
    include: {
      rooms: { orderBy: { createdAt: 'asc' } },
      project: { select: { id: true, name: true, projectNumber: true } }
    },
    orderBy: { createdAt: 'desc' },
    take: 40
  });
  res.json(list);
});

// ── POST /api/floorplans/upload ───────────────────────────────────────────────
router.post('/upload', auth(), async (req, res) => {
  const schema = z.object({
    fileName: z.string().min(1),
    base64Data: z.string().min(4),
    mimeType: z.string().optional(),
    title: z.string().optional(),
    projectId: z.string().optional().nullable(),
    builtUpAreaSqft: z.coerce.number().positive().optional().nullable(),
    unitSystem: z.enum(['mm', 'ft']).default('mm'),
    autoAnalyze: z.boolean().default(true)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Valid fileName and base64Data are required.' });
  }

  if (parsed.data.projectId) {
    const acc = await accessibleProject(parsed.data.projectId, req.user, 'projects', 'VIEW');
    if (!acc) return res.status(403).json({ message: 'Access denied to selected project.' });
  }

  const validation = validateUploadPayload({
    ...parsed.data,
    maxBytes: 20 * 1024 * 1024
  });
  if (!validation.valid || !ALLOWED_EXTS.has(validation.ext)) {
    return res.status(400).json({ message: validation.message || 'Unsupported floor plan format. Supported: PDF, PNG, JPG, JPEG, WEBP, DWG, DXF.' });
  }
  const { buffer, ext, storedFileName } = validation;

  fs.writeFileSync(path.join(floorPlanUploadsDir, storedFileName), buffer);

  const fp = await prisma.floorPlan.create({
    data: {
      companyId: req.user.companyId || 'default',
      projectId: parsed.data.projectId || null,
      title: parsed.data.title || parsed.data.fileName.replace(/\.[^.]+$/, ''),
      originalFileName: parsed.data.fileName,
      storedFileName,
      mimeType: validation.mimeType || inferMime(ext),
      fileFormat: ext.replace('.', '').toUpperCase(),
      sizeBytes: buffer.length,
      unitSystem: parsed.data.unitSystem,
      builtUpAreaSqft: parsed.data.builtUpAreaSqft ?? null,
      status: 'UPLOADED',
      uploadedById: req.user.id
    }
  });

  await recordAudit(req.user.id, 'FLOORPLAN_UPLOADED', 'FloorPlan', fp.id, `${fp.originalFileName} (${fp.fileFormat})`);

  if (parsed.data.autoAnalyze) {
    const analyzed = await runAnalysisAndPersist(fp, buffer, req.user);
    return res.status(201).json(analyzed);
  }

  res.status(201).json(fp);
});

async function runAnalysisAndPersist(fp, buffer, user) {
  let extractedHintText = '';
  if (fp.fileFormat === 'PDF') {
    try {
      const pdfDoc = await extractPdfDocument(buffer, fp.originalFileName);
      extractedHintText = (pdfDoc.pages || []).map((p) => p.text || '').join('\n');
    } catch {
      extractedHintText = '';
    }
  }

  const projects = await prisma.project.findMany({
    where: { companyId: fp.companyId },
    select: { id: true, name: true, location: true, customer: { select: { name: true } } },
    take: 50
  });

  const analysis = await analyseFloorPlan({
    buffer,
    fileName: fp.originalFileName,
    mimeType: fp.mimeType || 'image/png',
    extractedHintText,
    existingProjects: projects
  });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.floorPlanRoom.deleteMany({ where: { floorPlanId: fp.id } });
    for (const r of analysis.rooms || []) {
      await tx.floorPlanRoom.create({
        data: {
          floorPlanId: fp.id,
          name: r.name || 'Room',
          roomType: r.roomType || 'Room',
          lengthMm: r.lengthMm ?? null,
          widthMm: r.widthMm ?? null,
          heightMm: 3048,
          lengthFt: r.lengthFt ?? null,
          widthFt: r.widthFt ?? null,
          areaSqft: r.approxAreaSqft ?? null,
          dimensionLabel: r.dimensionLabel || null,
          doorsJson: Array.isArray(r.doors) ? r.doors : [],
          windowsJson: Array.isArray(r.windows) ? r.windows : [],
          furnitureJson: Array.isArray(r.furniture) ? r.furniture : [],
          confidence: Number(r.confidence || 0.5),
          sourceType: 'DETECTED',
          isUncertain: Boolean(r.isUncertain || r.lengthMm == null || r.widthMm == null),
          isVerified: false
        }
      });
    }

    return tx.floorPlan.update({
      where: { id: fp.id },
      data: {
        status: 'NEEDS_VERIFICATION',
        analysisProvider: analysis.analysisProvider,
        confidence: analysis.confidence,
        carpetAreaSqft: analysis.carpetAreaSqft ?? fp.carpetAreaSqft,
        builtUpAreaSqft: analysis.builtUpAreaSqft ?? fp.builtUpAreaSqft,
        extractedText: analysis.extractedText,
        rawAnalysisJson: analysis,
        openingsJson: { doors: analysis.doors || [], windows: analysis.windows || [], furniture: analysis.furniture || [] },
        warningsJson: analysis.warnings || [],
        unidentifiedCount: analysis.uncertainRoomCount || 0
      },
      include: { rooms: { orderBy: { createdAt: 'asc' } } }
    });
  });

  await recordAudit(user.id, 'FLOORPLAN_ANALYZED', 'FloorPlan', fp.id, `Provider=${analysis.analysisProvider}, rooms=${updated.rooms.length}`);
  return updated;
}

// ── POST /api/floorplans/:id/analyze ──────────────────────────────────────────
router.post('/:id/analyze', auth(), async (req, res) => {
  const fp = await prisma.floorPlan.findUnique({ where: { id: req.params.id } });
  if (!fp) return res.status(404).json({ message: 'Floor plan not found.' });
  if (!await canAccessFloorPlan(fp, req.user)) return res.status(403).json({ message: 'Access denied to this floor plan.' });
  const diskPath = fp.storedFileName ? path.join(floorPlanUploadsDir, path.basename(fp.storedFileName)) : null;
  if (!diskPath || !fs.existsSync(diskPath)) {
    return res.status(404).json({ message: 'Floor plan binary not found on disk.' });
  }
  const buffer = fs.readFileSync(diskPath);
  const updated = await runAnalysisAndPersist(fp, buffer, req.user);
  res.json(updated);
});

// ── GET /api/floorplans/:id/rooms ─────────────────────────────────────────────
router.get('/:id/rooms', auth(), async (req, res) => {
  const fp = await prisma.floorPlan.findUnique({
    where: { id: req.params.id },
    include: {
      rooms: { orderBy: { createdAt: 'asc' } },
      project: { select: { id: true, name: true, projectNumber: true } }
    }
  });
  if (!fp) return res.status(404).json({ message: 'Floor plan not found.' });
  if (!await canAccessFloorPlan(fp, req.user)) return res.status(403).json({ message: 'Access denied to this floor plan.' });
  res.json({
    ...fp,
    fileUrl: `/api/floorplans/${fp.id}/file`
  });
});

// ── GET /api/floorplans/:id/file ──────────────────────────────────────────────
router.get('/:id/file', auth(), async (req, res) => {
  const fp = await prisma.floorPlan.findUnique({ where: { id: req.params.id } });
  if (!fp || !fp.storedFileName) return res.status(404).json({ message: 'Floor plan file not found.' });
  if (!await canAccessFloorPlan(fp, req.user)) return res.status(403).json({ message: 'Access denied.' });
  if (parsed.data.projectId) {
    const target = await accessibleProject(parsed.data.projectId, req.user, 'projects', 'EDIT');
    if (!target) return res.status(403).json({ message: 'Access denied to target project.' });
  }
  const candidate = path.resolve(floorPlanUploadsDir, path.basename(fp.storedFileName));
  if (!candidate.startsWith(path.resolve(floorPlanUploadsDir)) || !fs.existsSync(candidate)) {
    return res.status(404).json({ message: 'File not found in storage.' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (fp.mimeType) res.setHeader('Content-Type', fp.mimeType);
  res.sendFile(candidate);
});

// ── PUT /api/floorplans/:id (manual room corrections & measurement entry) ─────
router.put('/:id', auth(), async (req, res) => {
  const fp = await prisma.floorPlan.findUnique({ where: { id: req.params.id }, include: { rooms: true } });
  if (!fp) return res.status(404).json({ message: 'Floor plan not found.' });
  if (!await canAccessFloorPlan(fp, req.user, 'EDIT')) return res.status(403).json({ message: 'Access denied.' });

  const roomSchema = z.object({
    id: z.string().optional(),
    name: z.string().min(1),
    roomType: z.string().default('Room'),
    lengthMm: z.coerce.number().positive().nullable().optional(),
    widthMm: z.coerce.number().positive().nullable().optional(),
    heightMm: z.coerce.number().positive().optional(),
    lengthFt: z.coerce.number().positive().nullable().optional(),
    widthFt: z.coerce.number().positive().nullable().optional(),
    doorsJson: z.any().optional(),
    windowsJson: z.any().optional(),
    furnitureJson: z.any().optional(),
    sourceType: z.enum(['DETECTED', 'MANUAL']).optional(),
    isVerified: z.boolean().optional(),
    notes: z.string().optional().nullable()
  });

  const bodySchema = z.object({
    title: z.string().optional(),
    projectId: z.string().optional().nullable(),
    builtUpAreaSqft: z.coerce.number().positive().nullable().optional(),
    carpetAreaSqft: z.coerce.number().positive().nullable().optional(),
    unitSystem: z.enum(['mm', 'ft']).optional(),
    wallsJson: z.any().optional(),
    openingsJson: z.any().optional(),
    rooms: z.array(roomSchema).optional()
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Invalid floor plan update payload.' });
  }

  const updated = await prisma.$transaction(async (tx) => {
    let computedCarpet = parsed.data.carpetAreaSqft ?? fp.carpetAreaSqft;
    let unidentified = fp.unidentifiedCount;

    if (Array.isArray(parsed.data.rooms)) {
      await tx.floorPlanRoom.deleteMany({ where: { floorPlanId: fp.id } });
      let sumArea = 0;
      let missingCnt = 0;

      for (const r of parsed.data.rooms) {
        const lMm = r.lengthMm ?? (r.lengthFt != null ? Math.round(r.lengthFt * FT_TO_MM) : null);
        const wMm = r.widthMm ?? (r.widthFt != null ? Math.round(r.widthFt * FT_TO_MM) : null);
        const lFt = r.lengthFt ?? (lMm != null ? Math.round((lMm / FT_TO_MM) * 100) / 100 : null);
        const wFt = r.widthFt ?? (wMm != null ? Math.round((wMm / FT_TO_MM) * 100) / 100 : null);
        const areaSqft = lFt && wFt ? Math.round(lFt * wFt * 10) / 10 : null;
        if (areaSqft) sumArea += areaSqft;
        const uncertain = lMm == null || wMm == null;
        if (uncertain) missingCnt += 1;

        await tx.floorPlanRoom.create({
          data: {
            floorPlanId: fp.id,
            name: r.name,
            roomType: r.roomType || 'Room',
            lengthMm: lMm,
            widthMm: wMm,
            heightMm: r.heightMm || 3048,
            lengthFt: lFt,
            widthFt: wFt,
            areaSqft,
            dimensionLabel: lMm && wMm ? `${Math.round(lMm)}mm × ${Math.round(wMm)}mm (${lFt}′ × ${wFt}′)` : 'Requires manual input',
            doorsJson: r.doorsJson ?? [],
            windowsJson: r.windowsJson ?? [],
            furnitureJson: r.furnitureJson ?? [],
            confidence: r.sourceType === 'MANUAL' || r.isVerified ? 1.0 : 0.85,
            sourceType: r.sourceType || 'MANUAL',
            isUncertain: uncertain,
            isVerified: Boolean(!uncertain && (r.isVerified ?? true)),
            notes: r.notes || null
          }
        });
      }
      if (sumArea > 0 && parsed.data.carpetAreaSqft === undefined) {
        computedCarpet = Math.round(sumArea * 10) / 10;
      }
      unidentified = missingCnt;
    }

    return tx.floorPlan.update({
      where: { id: fp.id },
      data: {
        ...(parsed.data.title ? { title: parsed.data.title } : {}),
        ...(parsed.data.projectId !== undefined ? { projectId: parsed.data.projectId } : {}),
        ...(parsed.data.unitSystem ? { unitSystem: parsed.data.unitSystem } : {}),
        ...(parsed.data.builtUpAreaSqft !== undefined ? { builtUpAreaSqft: parsed.data.builtUpAreaSqft } : {}),
        ...(parsed.data.wallsJson !== undefined ? { wallsJson: parsed.data.wallsJson } : {}),
        ...(parsed.data.openingsJson !== undefined ? { openingsJson: parsed.data.openingsJson } : {}),
        carpetAreaSqft: computedCarpet,
        unidentifiedCount: unidentified
      },
      include: { rooms: { orderBy: { createdAt: 'asc' } } }
    });
  });

  await recordAudit(req.user.id, 'FLOORPLAN_UPDATED', 'FloorPlan', fp.id, `Updated ${updated.rooms.length} room(s)`);
  res.json(updated);
});

// ── POST /api/floorplans/:id/approve (Designer Approval Gate) ─────────────────
router.post('/:id/approve', auth(STAFF_ROLES), async (req, res) => {
  const fp = await prisma.floorPlan.findUnique({
    where: { id: req.params.id },
    include: { rooms: true }
  });
  if (!fp) return res.status(404).json({ message: 'Floor plan not found.' });
  if (!fp.rooms.length) {
    return res.status(400).json({ message: 'Add or detect at least one verified room before approving.' });
  }
  const missingDims = fp.rooms.filter((r) => r.lengthFt == null || r.widthFt == null);
  if (missingDims.length > 0) {
    return res.status(400).json({
      message: `${missingDims.length} room(s) still have missing dimensions (${missingDims.map((r) => r.name).join(', ')}). Enter verified dimensions before approval.`
    });
  }

  const targetProjectId = req.body?.projectId || fp.projectId;
  if (!await canAccessFloorPlan(fp, req.user, 'EDIT')) {
    return res.status(404).json({ message: 'Floor plan not found.' });
  }
  if (targetProjectId) {
    const target = await accessibleProject(targetProjectId, req.user, 'projects', 'EDIT');
    if (!target) return res.status(403).json({ message: 'Access denied to target project.' });
  }
  const approved = await prisma.$transaction(async (tx) => {
    await tx.floorPlanRoom.updateMany({
      where: { floorPlanId: fp.id },
      data: { isVerified: true, isUncertain: false }
    });

    const upd = await tx.floorPlan.update({
      where: { id: fp.id },
      data: {
        projectId: targetProjectId || null,
        status: 'APPROVED',
        unidentifiedCount: 0,
        approvedById: req.user.id,
        approvedByName: req.user.name,
        approvedAt: new Date()
      },
      include: { rooms: { orderBy: { createdAt: 'asc' } } }
    });

    if (targetProjectId) {
      // Sync verified rooms into Project.rooms (add missing rooms without deleting custom ones)
      const existingRooms = await tx.room.findMany({ where: { projectId: targetProjectId } });
      const existingNames = new Set(existingRooms.map((r) => r.name.toLowerCase()));
      for (const r of upd.rooms) {
        if (!existingNames.has(r.name.toLowerCase())) {
          await tx.room.create({
            data: {
              projectId: targetProjectId,
              name: r.name,
              roomType: r.roomType || 'Room',
              lengthFt: Number(r.lengthFt || 12),
              widthFt: Number(r.widthFt || 10),
              heightFt: Math.round(((r.heightMm || 3048) / FT_TO_MM) * 10) / 10
            }
          });
        }
      }
      if (upd.carpetAreaSqft) {
        await tx.project.update({
          where: { id: targetProjectId },
          data: { areaSqft: upd.carpetAreaSqft }
        });
      }
      await tx.projectApproval.create({
        data: {
          projectId: targetProjectId,
          entityType: 'FLOOR_PLAN',
          entityId: fp.id,
          status: 'APPROVED',
          requestedById: fp.uploadedById,
          reviewedById: req.user.id,
          reviewedByName: req.user.name,
          comments: req.body?.comments || 'Floor plan dimensions verified and approved for 2D/3D design.',
          reviewedAt: new Date()
        }
      });
    }

    return upd;
  });

  await recordAudit(req.user.id, 'FLOORPLAN_APPROVED', 'FloorPlan', fp.id, `Approved with ${approved.rooms.length} verified rooms`);
  res.json(approved);
});

export default router;
