import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { auth, recordAudit, accessibleProject } from '../middleware/auth.js';
import { prisma, STAFF_ROLES } from '../utils/roles.js';
import { calculateProjectQuantities, round2 } from '../services/quantityEngine.js';
import { computeProjectCosting } from '../services/costingEngine.js';
import { executeSceneModification } from '../services/aiSceneModifier.js';
import {
  callGeminiInteraction,
  DEFAULT_GEMINI_MODEL,
  extractInteractionText,
  isGeminiConfigured
} from '../services/geminiClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsUploadsDir = path.join(__dirname, '..', '..', 'private_uploads', 'assets');
if (!fs.existsSync(assetsUploadsDir)) fs.mkdirSync(assetsUploadsDir, { recursive: true });

const router = express.Router();

export const DESIGN_STYLES = [
  'Modern',
  'Contemporary',
  'Minimalist',
  'Scandinavian',
  'Japandi',
  'Luxury',
  'Classic',
  'Modern Classic',
  'Industrial',
  'Bohemian',
  'Art Deco',
  'Traditional Indian',
  'Organic Modern',
  'Coastal'
];

const STYLE_PALETTES = {
  Modern: { wallColor: '#F5F5F3', floorColor: '#B8ADA0', primaryWood: '#5C4A3B', accent: '#2C3E50', floorTexture: 'tile', wallTexture: 'paint' },
  Contemporary: { wallColor: '#F7F5F0', floorColor: '#C89D66', primaryWood: '#8D714D', accent: '#3B4D42', floorTexture: 'tile', wallTexture: 'paint' },
  Minimalist: { wallColor: '#FAFAFA', floorColor: '#D8D3C8', primaryWood: '#C4B097', accent: '#4A4A48', floorTexture: 'tile', wallTexture: 'paint' },
  Scandinavian: { wallColor: '#F9F8F4', floorColor: '#D6B892', primaryWood: '#C9A982', accent: '#7D8E7E', floorTexture: 'wood', wallTexture: 'paint' },
  Japandi: { wallColor: '#F4F1EA', floorColor: '#C8B092', primaryWood: '#9E8264', accent: '#485247', floorTexture: 'wood', wallTexture: 'paint' },
  Luxury: { wallColor: '#F4F0E8', floorColor: '#E8E2D5', primaryWood: '#4A3525', accent: '#B89A5B', floorTexture: 'marble', wallTexture: 'paint' },
  Classic: { wallColor: '#F6F1E7', floorColor: '#C4A681', primaryWood: '#6B4423', accent: '#7B3F2E', floorTexture: 'wood', wallTexture: 'paint' },
  'Modern Classic': { wallColor: '#F7F4EE', floorColor: '#D6C8B4', primaryWood: '#5E4633', accent: '#1F3A52', floorTexture: 'marble', wallTexture: 'paint' },
  Industrial: { wallColor: '#E2E0DC', floorColor: '#7A7874', primaryWood: '#5A4331', accent: '#2B2B2B', floorTexture: 'tile', wallTexture: 'paint' },
  Bohemian: { wallColor: '#F7EFE4', floorColor: '#C99B6B', primaryWood: '#8B5A3C', accent: '#B86B4B', floorTexture: 'wood', wallTexture: 'paint' },
  'Art Deco': { wallColor: '#F3EFE6', floorColor: '#DCD2C0', primaryWood: '#3A2A20', accent: '#C59B43', floorTexture: 'marble', wallTexture: 'paint' },
  'Traditional Indian': { wallColor: '#F6EFE2', floorColor: '#B98E5C', primaryWood: '#6E472B', accent: '#8B3A2B', floorTexture: 'wood', wallTexture: 'paint' },
  'Organic Modern': { wallColor: '#EFE8DF', floorColor: '#C5B69F', primaryWood: '#5A3E2B', accent: '#87A96B', floorTexture: 'wood', wallTexture: 'paint' },
  Coastal: { wallColor: '#F7FAFC', floorColor: '#DECBA4', primaryWood: '#B59B78', accent: '#5A8CA8', floorTexture: 'wood', wallTexture: 'paint' }
};

function buildRoomGeometryItems(room, style, variationIdx = 0) {
  const L = Math.max(8, Number(room?.lengthFt || 16));
  const W = Math.max(8, Number(room?.widthFt || 12));
  const H = Math.max(8, Number(room?.heightFt || 10));
  const pal = STYLE_PALETTES[style] || STYLE_PALETTES.Contemporary;
  const rType = String(room?.roomType || room?.name || 'Living Room').toLowerCase();
  const shift = variationIdx === 1 ? 0.5 : variationIdx === 2 ? -0.4 : 0;
  const items = [];

  if (rType.includes('kitchen')) {
    const runLen = round2(Math.min(L - 1.5, Math.max(7, L * 0.72)));
    items.push(
      { id: `gen-kit-${variationIdx}-1`, type: 'kitchen', name: `${style} Modular Kitchen Run`, category: 'Carpentry', xFt: 0.5, yFt: 0.4, wFt: runLen, dFt: 2.2, hFt: 3.0, rot: 0, rotY: 0, color: pal.primaryWood, accentColor: '#EFECE6', textureType: 'laminate', accentTextureType: 'quartz', thicknessMm: 18 },
      { id: `gen-kit-${variationIdx}-2`, type: 'plumbing', name: 'SS Sink & Tap Point', category: 'MEP', xFt: round2(runLen * 0.45), yFt: 0.5, wFt: 2.0, dFt: 1.8, hFt: 3.0, rot: 0, rotY: 0, color: '#3B82A6', textureType: 'metal' },
      { id: `gen-kit-${variationIdx}-3`, type: 'electrical', name: 'Hob & Chimney Point', category: 'MEP', xFt: round2(runLen * 0.75), yFt: 0.4, wFt: 1.0, dFt: 0.6, hFt: 4.0, rot: 0, rotY: 0, color: '#C86D3B', textureType: 'metal' }
    );
  } else if (rType.includes('bed')) {
    const bedW = L >= 12 ? 6.5 : 5.5;
    const bedD = 6.8;
    const wardW = round2(Math.min(W - 2.5, Math.max(5.5, W * 0.55)));
    items.push(
      { id: `gen-bed-${variationIdx}-1`, type: 'bed', name: `${style} Upholstered Bed`, category: 'Furniture', xFt: round2(Math.max(1, (L - bedW) / 2 + shift)), yFt: 0.6, wFt: bedW, dFt: bedD, hFt: 3.2, rot: 0, rotY: 0, color: pal.accent, accentColor: pal.primaryWood, textureType: 'fabric', accentTextureType: 'wood' },
      { id: `gen-bed-${variationIdx}-2`, type: 'wardrobe', name: `${style} Sliding Wardrobe`, category: 'Carpentry', xFt: 0.4, yFt: round2(Math.max(2, W - 2.4)), wFt: wardW, dFt: 2.0, hFt: Math.min(8, H - 1.5), rot: 0, rotY: 0, color: pal.primaryWood, accentColor: '#D4A76A', textureType: 'wood', accentTextureType: 'metal', thicknessMm: 18 },
      { id: `gen-bed-${variationIdx}-3`, type: 'light', name: 'Warm Bedside Pendant', category: 'Lighting', xFt: round2(Math.max(0.5, (L - bedW) / 2 - 1.4)), yFt: 1.0, wFt: 1.2, dFt: 1.2, hFt: 5.8, rot: 0, rotY: 0, color: '#D9A74A', textureType: 'metal' }
    );
  } else if (rType.includes('dining')) {
    items.push(
      { id: `gen-din-${variationIdx}-1`, type: 'dining', name: `${style} 6-Seater Dining Table`, category: 'Furniture', xFt: round2(Math.max(1.5, (L - 6) / 2)), yFt: round2(Math.max(1.5, (W - 3.2) / 2)), wFt: 6.0, dFt: 3.2, hFt: 2.5, rot: 0, rotY: 0, color: pal.primaryWood, textureType: 'wood' },
      { id: `gen-din-${variationIdx}-2`, type: 'wardrobe', name: 'Crockery & Bar Console', category: 'Carpentry', xFt: 0.8, yFt: 0.4, wFt: 5.0, dFt: 1.6, hFt: 6.5, rot: 0, rotY: 0, color: pal.accent, textureType: 'laminate', thicknessMm: 18 }
    );
  } else {
    // Living Room / General
    const sofaW = Math.min(8.0, Math.max(6.0, L * 0.45));
    items.push(
      { id: `gen-liv-${variationIdx}-1`, type: variationIdx === 1 ? 'sectional' : 'sofa', name: `${style} Lounge Sofa`, category: 'Furniture', xFt: round2(Math.max(1, (L - sofaW) / 2 + shift)), yFt: round2(Math.max(4, W - 4.2)), wFt: sofaW, dFt: variationIdx === 1 ? 4.8 : 3.0, hFt: 2.8, rot: 0, rotY: 0, color: pal.accent, accentColor: pal.primaryWood, textureType: 'fabric', accentTextureType: 'wood' },
      { id: `gen-liv-${variationIdx}-2`, type: 'table', name: `${style} Coffee Table`, category: 'Furniture', xFt: round2(Math.max(1.5, (L - 4) / 2)), yFt: round2(Math.max(2.6, W - 7.0)), wFt: 4.0, dFt: 2.2, hFt: 1.4, rot: 0, rotY: 0, color: '#D6CEC0', textureType: 'marble' },
      { id: `gen-liv-${variationIdx}-3`, type: 'tv', name: `${style} TV & Media Wall Unit`, category: 'Carpentry', xFt: round2(Math.max(1, (L - 7.5) / 2)), yFt: 0.4, wFt: 7.5, dFt: 1.5, hFt: 2.0, rot: 0, rotY: 0, color: pal.primaryWood, accentColor: '#D4A76A', textureType: 'wood', accentTextureType: 'metal', thicknessMm: 18 },
      { id: `gen-liv-${variationIdx}-4`, type: 'light', name: 'Architectural Floor Lamp', category: 'Lighting', xFt: round2(Math.max(0.8, L - 2.2)), yFt: round2(Math.max(2, W - 3.6)), wFt: 1.4, dFt: 1.4, hFt: 6.0, rot: 0, rotY: 0, color: '#F3D299', textureType: 'metal' }
    );
  }

  // Always add accurate door & window openings on perimeter
  items.push(
    { id: `gen-open-${variationIdx}-d`, type: 'door', name: 'Main Entry Door', category: 'Opening', xFt: 0.5, yFt: round2(W - 0.5), wFt: 3.2, dFt: 0.5, hFt: 7.5, rot: 0, rotY: 0, color: '#7A5C3E', textureType: 'wood' },
    { id: `gen-open-${variationIdx}-w`, type: 'window', name: 'Glazed Daylight Window', category: 'Opening', xFt: round2(L - 5.5), yFt: 0.1, wFt: 5.0, dFt: 0.4, hFt: 5.5, rot: 0, rotY: 0, color: '#7BB5E8', textureType: 'glass', opacity: 0.55 }
  );

  return {
    roomId: room?.id || null,
    roomName: room?.name || 'Living Room',
    roomLengthFt: L,
    roomWidthFt: W,
    wallHeightFt: H,
    wallThicknessMm: 150,
    wallColor: pal.wallColor,
    wallTexture: pal.wallTexture,
    floorColor: pal.floorColor,
    floorTexture: pal.floorTexture,
    unitSystem: 'mm',
    items
  };
}

// ── POST /api/design/generate ─────────────────────────────────────────────────
router.post('/generate', auth(), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    roomId: z.string().optional().nullable(),
    roomType: z.string().optional(),
    designStyle: z.string().default('Contemporary'),
    materialPreference: z.string().optional(),
    colorPalette: z.string().optional(),
    budget: z.coerce.number().nonnegative().optional(),
    furnitureRequirements: z.string().optional(),
    packageTier: z.enum(['Basic', 'Standard', 'Premium', 'Economy', 'Luxury']).default('Standard'),
    variationsCount: z.coerce.number().int().min(1).max(3).default(3)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Valid projectId and design parameters are required.' });
  }

  const acc = await accessibleProject(parsed.data.projectId, req.user, 'projects', 'VIEW');
  if (!acc) return res.status(403).json({ message: 'Access denied to this project.' });

  const [project, materials, configSetting] = await Promise.all([
    prisma.project.findUnique({ where: { id: acc.id }, include: { rooms: true, designs: { orderBy: { version: 'desc' }, take: 1 } } }),
    prisma.material.findMany({ where: { companyId: acc.companyId || 'default' }, include: { supplier: { select: { id: true, name: true } } } }),
    prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } })
  ]);
  if (!project) return res.status(404).json({ message: 'Project not found.' });

  const targetRoom = parsed.data.roomId
    ? project.rooms.find((r) => r.id === parsed.data.roomId) || project.rooms[0]
    : project.rooms[0] || { id: null, name: parsed.data.roomType || 'Living Room', roomType: parsed.data.roomType || 'Living Room', lengthFt: 16, widthFt: 12, heightFt: 10 };

  const style = DESIGN_STYLES.includes(parsed.data.designStyle) ? parsed.data.designStyle : 'Contemporary';
  const baseVersion = (project.designs?.[0]?.version || 0);

  // Optional Gemini concept enrichment (narrative + lighting + ceiling recommendations)
  let aiConceptSummary = null;
  if (isGeminiConfigured()) {
    try {
      const interaction = await callGeminiInteraction({
        model: DEFAULT_GEMINI_MODEL,
        systemInstruction: 'You are a senior interior architect. Return valid JSON with keys: conceptSummary (string), lightingPlan (array of {fixture, location, wattage, colorTemp}), ceilingDesign ({type, dropMm, finish, coveLighting}), wallElevationNotes (string), materialRecommendations (array of strings). Never fabricate prices.',
        input: `Design a ${style} interior for room "${targetRoom.name}" (${targetRoom.lengthFt}ft x ${targetRoom.widthFt}ft x ${targetRoom.heightFt}ft) in project "${project.name}". Material preference: ${parsed.data.materialPreference || 'BWP Plywood & Matte Laminate'}. Colour palette: ${parsed.data.colorPalette || 'Warm neutrals'}. Budget target: ₹${parsed.data.budget || project.budget || 0}. Furniture: ${parsed.data.furnitureRequirements || 'Standard room set'}.`,
        responseFormat: { type: 'text', mime_type: 'application/json' },
        temperature: 0.4
      });
      const txt = extractInteractionText(interaction);
      if (txt) aiConceptSummary = JSON.parse(txt);
    } catch {
      aiConceptSummary = null;
    }
  }

  const variationLabels = ['Option A — Balanced Studio Layout', 'Option B — Open Lounge & Storage Focus', 'Option C — Signature Architectural Concept'];
  const createdVariations = [];

  for (let i = 0; i < parsed.data.variationsCount; i++) {
    const canvasData = buildRoomGeometryItems(targetRoom, style, i);
    const calc = calculateProjectQuantities({
      project,
      rooms: [targetRoom],
      components: [],
      designItems: canvasData.items,
      materials,
      config: configSetting?.value || {},
      packageTier: parsed.data.packageTier === 'Basic' ? 'Economy' : parsed.data.packageTier
    });
    const costing = computeProjectCosting({
      project,
      boqItems: calc.boqRows,
      bomItems: calc.bomRows,
      labourRequirements: calc.labourRequirements,
      config: configSetting?.value || {}
    });

    const lightingPlan = aiConceptSummary?.lightingPlan || [
      { fixture: '12W Warm Architectural COB', location: 'Perimeter False Ceiling', count: Math.max(4, Math.ceil((targetRoom.lengthFt * targetRoom.widthFt) / 36)), colorTemp: '3000K Warm White' },
      { fixture: '24V Recessed Linear LED Strip', location: 'Ceiling Cove & Wardrobe Pelmet', lengthM: round2(2 * (targetRoom.lengthFt + targetRoom.widthFt) * 0.3048 * 0.65), colorTemp: '3000K' }
    ];
    const ceilingDesign = aiConceptSummary?.ceilingDesign || {
      type: `${style} Peripheral Gypsum Cove Ceiling`,
      dropMm: 125,
      finish: 'Matte Acrylic Emulsion',
      coveLighting: true
    };

    const design = await prisma.designVersion.create({
      data: {
        projectId: project.id,
        roomId: targetRoom.id || null,
        version: baseVersion + i + 1,
        title: `${style} ${targetRoom.name} — ${variationLabels[i]}`,
        style,
        variationLabel: `Option ${String.fromCharCode(65 + i)}`,
        status: 'DRAFT',
        canvasData,
        lightingPlanJson: lightingPlan,
        ceilingDesignJson: ceilingDesign,
        estimatedCost: costing.estimated.finalValue,
        notes: aiConceptSummary?.conceptSummary || `${style} interior design generated from verified room geometry (${targetRoom.lengthFt}′ × ${targetRoom.widthFt}′ × ${targetRoom.heightFt}′).`,
        createdBy: req.user.name
      }
    });

    createdVariations.push({
      ...design,
      costBreakdown: costing.estimated,
      bomItemCount: calc.bomRows.length,
      boqItemCount: calc.boqRows.length,
      aiEnriched: Boolean(aiConceptSummary)
    });
  }

  await recordAudit(req.user.id, 'AI_DESIGN_GENERATED', 'DesignVersion', project.id, `Generated ${createdVariations.length} ${style} variations`);
  res.status(201).json({
    projectId: project.id,
    room: targetRoom,
    style,
    variations: createdVariations
  });
});

// ── POST /api/design/apply-instruction (Real AI 2D/3D Scene Mutation) ─────────
router.post('/apply-instruction', auth(), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    instruction: z.string().min(3).max(1000),
    roomId: z.string().optional().nullable()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Valid projectId and design instruction are required.' });

  const acc = await accessibleProject(parsed.data.projectId, req.user, 'projects', 'VIEW');
  if (!acc) return res.status(403).json({ message: 'Access denied to this project.' });

  const result = await executeSceneModification({
    projectId: acc.id,
    instruction: parsed.data.instruction,
    user: req.user,
    roomId: parsed.data.roomId || null
  });
  if (!result.applied) {
    return res.status(422).json({ message: result.reason || 'Instruction could not be mapped to a 2D/3D modification.' });
  }
  res.status(201).json(result);
});

// ── POST /api/design/undo/:projectId (Revert to previous DesignVersion) ───────
router.post('/undo/:projectId', auth(), async (req, res) => {
  const acc = await accessibleProject(req.params.projectId, req.user, 'projects', 'VIEW');
  if (!acc) return res.status(403).json({ message: 'Access denied.' });

  const versions = await prisma.designVersion.findMany({
    where: { projectId: acc.id },
    orderBy: { version: 'desc' },
    take: 2
  });
  if (versions.length < 2) {
    return res.status(400).json({ message: 'No previous design version available to undo.' });
  }
  const previous = versions[1];
  const restored = await prisma.designVersion.create({
    data: {
      projectId: acc.id,
      roomId: previous.roomId,
      version: versions[0].version + 1,
      title: `Restored v${previous.version} (${previous.title})`,
      status: 'DRAFT',
      canvasData: previous.canvasData,
      estimatedCost: previous.estimatedCost,
      createdBy: req.user.name
    }
  });
  await recordAudit(req.user.id, 'DESIGN_UNDO_RESTORED', 'DesignVersion', restored.id, `Restored v${previous.version}`);
  res.json({ restored, canvasData: restored.canvasData });
});

// ── GET /api/design/styles ────────────────────────────────────────────────────
router.get('/styles/library', auth(), (_req, res) => {
  res.json(DESIGN_STYLES.map((name) => ({ name, ...STYLE_PALETTES[name] })));
});

// ── GET /api/design/:id ───────────────────────────────────────────────────────
router.get('/:id', auth(), async (req, res) => {
  const design = await prisma.designVersion.findUnique({ where: { id: req.params.id } });
  if (!design) return res.status(404).json({ message: 'Design version not found.' });
  const acc = await accessibleProject(design.projectId, req.user, 'projects', 'VIEW');
  if (!acc) return res.status(403).json({ message: 'Access denied.' });
  res.json(design);
});

// ── PUT /api/design/:id ───────────────────────────────────────────────────────
router.put('/:id', auth(), async (req, res) => {
  const design = await prisma.designVersion.findUnique({ where: { id: req.params.id } });
  if (!design) return res.status(404).json({ message: 'Design version not found.' });
  const acc = await accessibleProject(design.projectId, req.user, 'projects', 'VIEW');
  if (!acc) return res.status(403).json({ message: 'Access denied.' });

  const updated = await prisma.designVersion.update({
    where: { id: design.id },
    data: {
      ...(req.body.title ? { title: req.body.title } : {}),
      ...(req.body.style ? { style: req.body.style } : {}),
      ...(req.body.canvasData ? { canvasData: req.body.canvasData } : {}),
      ...(req.body.lightingPlanJson ? { lightingPlanJson: req.body.lightingPlanJson } : {}),
      ...(req.body.ceilingDesignJson ? { ceilingDesignJson: req.body.ceilingDesignJson } : {}),
      ...(req.body.notes !== undefined ? { notes: req.body.notes } : {})
    }
  });
  await recordAudit(req.user.id, 'DESIGN_UPDATED', 'DesignVersion', design.id, updated.title);
  res.json(updated);
});

// ── POST /api/design/:id/approve ──────────────────────────────────────────────
router.post('/:id/approve', auth(), async (req, res) => {
  const design = await prisma.designVersion.findUnique({ where: { id: req.params.id } });
  if (!design) return res.status(404).json({ message: 'Design version not found.' });
  const acc = await accessibleProject(design.projectId, req.user, 'projects', 'VIEW');
  if (!acc) return res.status(403).json({ message: 'Access denied.' });

  const nextStatus = req.body?.status === 'REJECTED' ? 'REJECTED' : 'APPROVED';
  const updated = await prisma.$transaction(async (tx) => {
    const upd = await tx.designVersion.update({
      where: { id: design.id },
      data: {
        status: nextStatus,
        approvedBy: req.user.name,
        approvedAt: new Date()
      }
    });
    await tx.projectApproval.create({
      data: {
        projectId: design.projectId,
        entityType: 'DESIGN_VERSION',
        entityId: design.id,
        revision: design.version,
        status: nextStatus,
        reviewedById: req.user.id,
        reviewedByName: req.user.name,
        comments: req.body?.comments || `Design variation ${nextStatus.toLowerCase()}.`,
        reviewedAt: new Date()
      }
    });
    return upd;
  });

  await recordAudit(req.user.id, `DESIGN_${nextStatus}`, 'DesignVersion', design.id, updated.title);
  res.json(updated);
});

// ── POST /api/design/:id/2d & POST /api/design/:id/3d ─────────────────────────
router.post('/:id/2d', auth(), async (req, res) => {
  const design = await prisma.designVersion.findUnique({ where: { id: req.params.id } });
  if (!design) return res.status(404).json({ message: 'Design version not found.' });
  const acc = await accessibleProject(design.projectId, req.user, 'projects', 'VIEW');
  if (!acc) return res.status(403).json({ message: 'Access denied.' });

  const mergedCanvas = { ...(design.canvasData || {}), ...(req.body.canvasData || req.body || {}) };
  const updated = await prisma.designVersion.update({
    where: { id: design.id },
    data: { canvasData: mergedCanvas }
  });
  res.json({ id: updated.id, mode: '2D', canvasData: updated.canvasData });
});

router.post('/:id/3d', auth(), async (req, res) => {
  const design = await prisma.designVersion.findUnique({ where: { id: req.params.id } });
  if (!design) return res.status(404).json({ message: 'Design version not found.' });
  const acc = await accessibleProject(design.projectId, req.user, 'projects', 'VIEW');
  if (!acc) return res.status(403).json({ message: 'Access denied.' });

  const canvas = { ...(design.canvasData || {}), ...(req.body.canvasData || {}) };
  const updated = await prisma.designVersion.update({
    where: { id: design.id },
    data: { canvasData: canvas }
  });
  res.json({
    id: updated.id,
    mode: '3D',
    roomDimensionsMm: {
      lengthMm: Math.round(Number(canvas.roomLengthFt || 16) * 304.8),
      widthMm: Math.round(Number(canvas.roomWidthFt || 12) * 304.8),
      heightMm: Math.round(Number(canvas.wallHeightFt || 10) * 304.8)
    },
    canvasData: updated.canvasData
  });
});

// ── REUSABLE FURNITURE ASSET LIBRARY (PROCEDURAL + GLB/GLTF) ──────────────────
router.get('/assets/library', auth(), async (req, res) => {
  const companyId = req.user.companyId || 'default';
  const assets = await prisma.furnitureAsset.findMany({
    where: { companyId, isActive: true },
    orderBy: { createdAt: 'desc' }
  });
  res.json(assets);
});

router.post('/assets/library', auth(STAFF_ROLES), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    assetType: z.string().default('sofa'),
    category: z.string().default('Furniture'),
    widthMm: z.coerce.number().positive().default(1800),
    depthMm: z.coerce.number().positive().default(900),
    heightMm: z.coerce.number().positive().default(850),
    defaultColor: z.string().default('#8D714D'),
    defaultTexture: z.string().default('wood'),
    fileName: z.string().optional(),
    base64Data: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid furniture asset payload.' });

  let modelFormat = 'PROCEDURAL';
  let storedFileName = null;
  let modelUrl = null;

  if (parsed.data.fileName && parsed.data.base64Data) {
    const ext = path.extname(parsed.data.fileName).toLowerCase();
    if (!['.glb', '.gltf'].includes(ext)) {
      return res.status(400).json({ message: 'Only .glb and .gltf 3D models are supported.' });
    }
    const clean = parsed.data.base64Data.includes(',') ? parsed.data.base64Data.split(',').pop() : parsed.data.base64Data;
    const buf = Buffer.from(clean, 'base64');
    if (buf.length > 20 * 1024 * 1024) return res.status(400).json({ message: '3D model exceeds 20 MB limit.' });
    storedFileName = `${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(assetsUploadsDir, storedFileName), buf);
    modelFormat = ext === '.glb' ? 'GLB' : 'GLTF';
  }

  const asset = await prisma.furnitureAsset.create({
    data: {
      companyId: req.user.companyId || 'default',
      name: parsed.data.name,
      assetType: parsed.data.assetType,
      category: parsed.data.category,
      modelFormat,
      storedFileName,
      widthMm: parsed.data.widthMm,
      depthMm: parsed.data.depthMm,
      heightMm: parsed.data.heightMm,
      defaultColor: parsed.data.defaultColor,
      defaultTexture: parsed.data.defaultTexture
    }
  });

  if (storedFileName) {
    modelUrl = `/api/design/assets/${asset.id}/model`;
    await prisma.furnitureAsset.update({ where: { id: asset.id }, data: { modelUrl } });
    asset.modelUrl = modelUrl;
  }

  await recordAudit(req.user.id, 'FURNITURE_ASSET_CREATED', 'FurnitureAsset', asset.id, `${asset.name} (${modelFormat})`);
  res.status(201).json(asset);
});

router.get('/assets/:id/model', auth(), async (req, res) => {
  const asset = await prisma.furnitureAsset.findUnique({ where: { id: req.params.id } });
  if (!asset || !asset.storedFileName) return res.status(404).json({ message: '3D model not found.' });
  const candidate = path.resolve(assetsUploadsDir, path.basename(asset.storedFileName));
  if (!candidate.startsWith(path.resolve(assetsUploadsDir)) || !fs.existsSync(candidate)) {
    return res.status(404).json({ message: 'Model binary missing.' });
  }
  res.setHeader('Content-Type', asset.modelFormat === 'GLB' ? 'model/gltf-binary' : 'model/gltf+json');
  res.sendFile(candidate);
});

export default router;
