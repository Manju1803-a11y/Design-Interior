import { PrismaClient } from '@prisma/client';
import { calculateProjectQuantities, round2 } from './quantityEngine.js';
import { computeProjectCosting } from './costingEngine.js';

const defaultPrisma = new PrismaClient();

const COLOR_MAP = {
  beige: '#E8DFD1',
  ivory: '#F7F5F0',
  white: '#FAFAFA',
  'off white': '#F4F1EA',
  sage: '#87A96B',
  'sage green': '#87A96B',
  olive: '#7A8B62',
  walnut: '#5A3E2B',
  teak: '#7A4E2D',
  oak: '#C49A6C',
  grey: '#A3A7AD',
  gray: '#A3A7AD',
  charcoal: '#2E3136',
  navy: '#1E3A5F',
  blue: '#4A6FA5',
  terracotta: '#C66B4A',
  cream: '#F5EFE0',
  taupe: '#B5A695',
  emerald: '#2E6F56',
  black: '#222222'
};

function detectColor(text) {
  const lower = String(text || '').toLowerCase();
  const keys = Object.keys(COLOR_MAP).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    if (lower.includes(k)) return { name: k, hex: COLOR_MAP[k] };
  }
  return null;
}

export function isSceneModificationIntent(message) {
  const q = String(message || '').toLowerCase();
  const hasAction = /\b(change|replace|add|insert|remove|delete|switch|update|apply|make|turn|create)\b/.test(q);
  const hasTarget = /\b(wall|floor|flooring|ceiling|sofa|l-shaped|sectional|wardrobe|bed|kitchen|tv|table|dining|lighting|led|teak|walnut|marble|wood|wooden|beige|sage|white|ivory|grey|color|colour|material)\b/.test(q);
  return hasAction && hasTarget;
}

/**
 * Parses natural-language interior design instructions and mutates a cloned canvasData object.
 * Returns { mutated, canvasData, changes }.
 */
export function applyInstructionToCanvas(rawCanvas, instruction, room = null) {
  const q = String(instruction || '').toLowerCase();
  const canvas = JSON.parse(JSON.stringify(rawCanvas || {}));
  canvas.roomLengthFt = Number(canvas.roomLengthFt || room?.lengthFt || 18);
  canvas.roomWidthFt = Number(canvas.roomWidthFt || room?.widthFt || 14);
  canvas.wallHeightFt = Number(canvas.wallHeightFt || room?.heightFt || 10);
  canvas.wallColor = canvas.wallColor || room?.wallColor || '#F7F5F0';
  canvas.floorColor = canvas.floorColor || room?.floorColor || '#C89D66';
  canvas.floorTexture = canvas.floorTexture || 'tile';
  canvas.wallTexture = canvas.wallTexture || 'paint';
  canvas.items = Array.isArray(canvas.items) ? canvas.items : [];

  const changes = [];
  const pickedColor = detectColor(q);

  // 1. Wall colour / paint / wallpaper change
  if (/\bwall(s)?\b/.test(q) && (pickedColor || /wallpaper|fluted|wood/.test(q))) {
    if (pickedColor) {
      canvas.wallColor = pickedColor.hex;
      changes.push(`Changed wall colour to ${pickedColor.name} (${pickedColor.hex})`);
    }
    if (/wood|fluted/.test(q)) {
      canvas.wallTexture = 'wood';
      changes.push('Applied fluted wood wall texture');
    } else if (/marble/.test(q)) {
      canvas.wallTexture = 'marble';
      changes.push('Applied marble wall cladding texture');
    }
  }

  // 2. Flooring change (wooden, marble, tile)
  if (/\b(floor|flooring)\b/.test(q)) {
    if (/wood|wooden|oak|teak|walnut|parquet/.test(q)) {
      canvas.floorTexture = 'wood';
      canvas.floorColor = pickedColor?.hex || '#A87C4F';
      changes.push(`Updated flooring to natural wood planks (${canvas.floorColor})`);
    } else if (/marble|italian|botticino/.test(q)) {
      canvas.floorTexture = 'marble';
      canvas.floorColor = pickedColor?.hex || '#E8E2D5';
      changes.push(`Updated flooring to Italian marble (${canvas.floorColor})`);
    } else if (/tile|vitrified|porcelain/.test(q)) {
      canvas.floorTexture = 'tile';
      canvas.floorColor = pickedColor?.hex || '#D6CEC0';
      changes.push(`Updated flooring to vitrified tiles (${canvas.floorColor})`);
    } else if (pickedColor) {
      canvas.floorColor = pickedColor.hex;
      changes.push(`Updated floor tone to ${pickedColor.name}`);
    }
  }

  // 3. False ceiling + LED strip lighting
  if (/\b(false\s*ceiling|cove\s*ceiling|ceiling|led\s*strip)\b/.test(q)) {
    canvas.ceilingType = 'Gypsum Cove Ceiling with Warm LED Strip';
    canvas.hasLedCove = true;
    const hasLight = canvas.items.some((i) => i.type === 'light');
    if (!hasLight || /add|led/.test(q)) {
      canvas.items.push({
        id: `ai-led-${Date.now()}`,
        type: 'light',
        name: 'Recessed LED Cove & COB Lighting',
        category: 'Lighting',
        xFt: round2(canvas.roomLengthFt / 2 - 0.7),
        yFt: round2(canvas.roomWidthFt / 2 - 0.7),
        wFt: 1.4,
        dFt: 1.4,
        hFt: Math.max(6, canvas.wallHeightFt - 1),
        rot: 0,
        rotY: 0,
        color: '#F3D299',
        textureType: 'metal'
      });
    }
    changes.push('Added false ceiling with recessed LED strip & architectural COB lighting');
  }

  // 4. Replace existing sofa with L-shaped / sectional sofa
  if (/\b(l[-\s]?shaped|sectional)\b/.test(q) && /\bsofa\b/.test(q)) {
    const idx = canvas.items.findIndex((i) => i.type === 'sofa' || i.type === 'sectional');
    const newSofa = {
      id: idx >= 0 ? canvas.items[idx].id : `ai-sec-${Date.now()}`,
      type: 'sectional',
      name: 'L-Shaped Sectional Sofa',
      category: 'Furniture',
      xFt: idx >= 0 ? canvas.items[idx].xFt : round2(Math.max(1, canvas.roomLengthFt / 2 - 4.2)),
      yFt: idx >= 0 ? canvas.items[idx].yFt : round2(Math.max(2, canvas.roomWidthFt - 6.0)),
      wFt: 8.5,
      dFt: 5.5,
      hFt: 2.8,
      rot: idx >= 0 ? Number(canvas.items[idx].rot || 0) : 0,
      rotY: idx >= 0 ? Number(canvas.items[idx].rotY || 0) : 0,
      color: pickedColor?.hex || '#87A96B',
      accentColor: '#5A3E2B',
      textureType: 'fabric',
      accentTextureType: 'wood'
    };
    if (idx >= 0) {
      canvas.items[idx] = newSofa;
      changes.push('Replaced existing sofa with an 8.5′ × 5.5′ L-Shaped Sectional Sofa');
    } else {
      canvas.items.push(newSofa);
      changes.push('Added an 8.5′ × 5.5′ L-Shaped Sectional Sofa');
    }
  }

  // 5. Add wardrobe
  if (/\bwardrobe(s)?\b/.test(q) && /\b(add|create|insert|place)\b/.test(q)) {
    canvas.items.push({
      id: `ai-ward-${Date.now()}`,
      type: 'wardrobe',
      name: pickedColor ? `${pickedColor.name.charAt(0).toUpperCase() + pickedColor.name.slice(1)} Sliding Wardrobe` : 'Modular Sliding Wardrobe',
      category: 'Carpentry',
      xFt: 0.5,
      yFt: 0.5,
      wFt: 7.0,
      dFt: 2.0,
      hFt: 7.5,
      rot: 0,
      rotY: 0,
      color: pickedColor?.hex || '#8D714D',
      accentColor: '#5A3E2B',
      textureType: /wood|teak|walnut/.test(q) ? 'wood' : 'laminate',
      thicknessMm: 18
    });
    changes.push('Added 7′ × 2′ × 7.5′ Modular Sliding Wardrobe to the 2D/3D layout');
  }

  // 6. Add modular kitchen
  if (/\bkitchen\b/.test(q) && /\b(add|create|build|modern|modular)\b/.test(q)) {
    const hasKitchen = canvas.items.some((i) => i.type === 'kitchen');
    if (!hasKitchen) {
      canvas.items.push({
        id: `ai-kit-${Date.now()}`,
        type: 'kitchen',
        name: 'Modern Modular Kitchen Run',
        category: 'Carpentry',
        xFt: 0.6,
        yFt: 0.5,
        wFt: Math.min(10, Math.max(7, canvas.roomLengthFt - 2)),
        dFt: 2.2,
        hFt: 3.0,
        rot: 0,
        rotY: 0,
        color: pickedColor?.hex || '#87A96B',
        accentColor: '#EFECE6',
        textureType: 'laminate',
        accentTextureType: 'quartz',
        thicknessMm: 18
      });
      changes.push('Added Modern Modular Kitchen with BWP carcass & quartz countertop');
    }
  }

  // 7. Change furniture/wardrobe/cabinet material or colour (e.g., teak wood, walnut)
  if (
    (/\b(furniture|wardrobe|cabinet|sofa|bed|tv|table)\b/.test(q) && (pickedColor || /\b(teak|walnut|oak|wood|marble|laminate|veneer)\b/.test(q))) &&
    !changes.some((c) => c.startsWith('Replaced existing sofa') || c.startsWith('Added 7′'))
  ) {
    const targetTypes = [];
    if (q.includes('wardrobe')) targetTypes.push('wardrobe');
    if (q.includes('sofa')) targetTypes.push('sofa', 'sectional');
    if (q.includes('bed')) targetTypes.push('bed');
    if (q.includes('tv')) targetTypes.push('tv');
    if (q.includes('table') || q.includes('dining')) targetTypes.push('table', 'dining');
    if (q.includes('kitchen')) targetTypes.push('kitchen');

    let updatedCount = 0;
    canvas.items = canvas.items.map((item) => {
      const matches = targetTypes.length === 0
        ? ['Furniture', 'Carpentry'].includes(item.category)
        : targetTypes.includes(item.type);
      if (!matches) return item;
      updatedCount += 1;
      const next = { ...item };
      if (pickedColor) next.color = pickedColor.hex;
      if (/\b(teak|walnut|oak|wood|veneer)\b/.test(q)) {
        next.textureType = 'wood';
        next.finishName = q.includes('teak') ? 'Natural Teak Wood' : q.includes('walnut') ? 'Walnut Veneer' : 'Natural Wood';
      } else if (/\bmarble\b/.test(q)) {
        next.textureType = 'marble';
        next.finishName = 'Italian Marble';
      } else if (/\blaminate\b/.test(q)) {
        next.textureType = 'laminate';
        next.finishName = 'Matte Laminate';
      }
      return next;
    });
    if (updatedCount > 0) {
      changes.push(`Updated material/colour on ${updatedCount} furniture/carpentry object(s)${pickedColor ? ` to ${pickedColor.name}` : ''}`);
    }
  }

  return {
    mutated: changes.length > 0,
    canvasData: canvas,
    changes
  };
}

/**
 * Executes an AI scene instruction against a project's live DesignVersion in Prisma,
 * saves a new DesignVersion (preserving history for undo), syncs DesignComponents,
 * and recalculates BOM/BOQ/Costing.
 */
export async function executeSceneModification({ projectId, instruction, user, roomId = null, prisma = defaultPrisma }) {
  const [project, materials, configSetting] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      include: {
        rooms: true,
        designs: { orderBy: { version: 'desc' }, take: 5 }
      }
    }),
    prisma.material.findMany({ include: { supplier: { select: { id: true, name: true } } } }),
    prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } })
  ]);

  if (!project) return { applied: false, reason: 'Project not found' };

  const activeRoom = roomId
    ? project.rooms.find((r) => r.id === roomId) || project.rooms[0]
    : project.rooms[0] || { id: null, name: 'Living Room', lengthFt: 18, widthFt: 14, heightFt: 10 };

  const latestDesign = project.designs?.[0] || null;
  const baseCanvas = latestDesign?.canvasData || {
    roomId: activeRoom?.id || null,
    roomName: activeRoom?.name || 'Living Room',
    roomLengthFt: activeRoom?.lengthFt || 18,
    roomWidthFt: activeRoom?.widthFt || 14,
    wallHeightFt: activeRoom?.heightFt || 10,
    wallColor: activeRoom?.wallColor || '#F7F5F0',
    floorColor: activeRoom?.floorColor || '#C89D66',
    floorTexture: 'tile',
    items: [
      { id: 'init-sofa', type: 'sofa', name: '3-Seater Sofa', category: 'Furniture', xFt: 5, yFt: 8.5, wFt: 7, dFt: 3, hFt: 2.8, rot: 0, rotY: 0, color: '#87A96B', textureType: 'fabric' },
      { id: 'init-tv', type: 'tv', name: 'Media Console & TV', category: 'Carpentry', xFt: 5, yFt: 0.6, wFt: 7.5, dFt: 1.5, hFt: 1.8, rot: 0, rotY: 0, color: '#5A3E2B', textureType: 'wood' }
    ]
  };

  const { mutated, canvasData, changes } = applyInstructionToCanvas(baseCanvas, instruction, activeRoom);
  if (!mutated) {
    return { applied: false, reason: 'No direct 2D/3D geometry change detected in instruction.' };
  }

  const nextVersion = (latestDesign?.version || 0) + 1;
  const calc = calculateProjectQuantities({
    project,
    rooms: project.rooms,
    components: [],
    designItems: canvasData.items,
    materials,
    config: configSetting?.value || {},
    packageTier: project.packageTier || 'Standard'
  });
  const costing = computeProjectCosting({
    project,
    boqItems: calc.boqRows,
    bomItems: calc.bomRows,
    labourRequirements: calc.labourRequirements,
    config: configSetting?.value || {}
  });

  const savedDesign = await prisma.$transaction(async (tx) => {
    const created = await tx.designVersion.create({
      data: {
        projectId: project.id,
        roomId: activeRoom?.id || null,
        version: nextVersion,
        title: `AI Edit v${nextVersion}: ${changes[0].slice(0, 64)}`,
        status: 'DRAFT',
        canvasData,
        estimatedCost: costing.estimated.finalValue,
        notes: `Applied via AI instruction: "${instruction}"`,
        createdBy: user?.name || 'DEZINE STREET AI'
      }
    });

    await tx.designComponent.deleteMany({ where: { projectId: project.id } });
    for (let idx = 0; idx < canvasData.items.length; idx++) {
      const it = canvasData.items[idx];
      const L = Math.max(0.5, Number(it.wFt || 4));
      const W = Math.max(0.4, Number(it.dFt || 2));
      const H = Math.max(0.5, Number(it.hFt || 3));
      await tx.designComponent.create({
        data: {
          projectId: project.id,
          roomId: activeRoom?.id || null,
          roomName: canvasData.roomName || activeRoom?.name || 'Living Room',
          componentKey: String(it.id || `ai-comp-${idx + 1}`),
          componentType: it.type || 'cabinet',
          name: it.name || 'Modular Unit',
          category: it.category || 'Carpentry',
          lengthFt: L,
          widthFt: W,
          heightFt: H,
          thicknessMm: Number(it.thicknessMm || 18),
          surfaceAreaSqft: round2(L * H + L * W),
          volumeCuft: round2(L * W * H),
          finishName: it.finishName || 'Matte',
          posX: Number(it.xFt || 0),
          posY: Number(it.yFt || 0),
          rotationDeg: Number(it.rotY ?? it.rot ?? 0)
        }
      });
    }

    await tx.auditLog.create({
      data: {
        userId: user?.id || null,
        action: 'AI_SCENE_MODIFIED',
        entity: 'DesignVersion',
        entityId: created.id,
        details: changes.join(' | ')
      }
    });

    return created;
  });

  return {
    applied: true,
    designVersionId: savedDesign.id,
    version: savedDesign.version,
    previousVersionId: latestDesign?.id || null,
    changes,
    canvasData,
    updatedCost: costing.estimated.finalValue,
    bomItemCount: calc.bomRows.length,
    boqItemCount: calc.boqRows.length
  };
}
