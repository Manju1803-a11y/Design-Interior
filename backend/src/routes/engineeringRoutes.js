import express from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { auth, recordAudit, accessibleProject, requirePermission } from '../middleware/auth.js';
import { prisma, STAFF_ROLES, WORKFORCE_ROLES, FINANCE_ROLES, isCustomerRole, makeDocNumber } from '../utils/roles.js';
import { calculateProjectQuantities, round2 } from '../services/quantityEngine.js';
import { calculateThreeTierEstimates, PRICING_TIERS } from '../services/threeTierPricingEngine.js';
import { parsePriceListEffectiveDate, parsePriceListUpload } from '../services/priceListImportService.js';
import { computeProjectCosting } from '../services/costingEngine.js';
import { buildProjectExcelWorkbook } from '../services/excelExportService.js';
import { buildProjectPdfBuffer } from '../services/pdfReportService.js';

const router = express.Router();

const PRICE_LIST_ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BUSINESS_ADMIN'];
const PRICE_LIST_EDITOR_ROLES = [...PRICE_LIST_ADMIN_ROLES, 'PROCUREMENT_MANAGER', 'PROCUREMENT', 'ESTIMATOR'];
const pricingConfigKey = (companyId) => `three_tier_pricing_config:${companyId}`;

async function validateImportedRates(file, companyId) {
  const parsed = await parsePriceListUpload(file);
  const materials = await prisma.material.findMany({
    where: { companyId, status: 'ACTIVE' },
    select: { id: true, sku: true, unit: true, name: true }
  });
  const bySku = new Map(materials.filter((material) => material.sku).map((material) => [material.sku.toLowerCase(), material]));
  const byId = new Map(materials.map((material) => [material.id, material]));
  const errors = [...parsed.errors];
  const seen = new Set();
  const rates = parsed.rates.map((rate) => {
    const material = bySku.get(rate.sku.toLowerCase()) || byId.get(rate.sku);
    if (!material?.sku) {
      errors.push(`Unknown or inactive material SKU "${rate.sku}". Add it to the material catalogue before importing rates.`);
      return null;
    }
    if (material.unit.toLowerCase() !== rate.unit.toLowerCase()) {
      errors.push(`Unit mismatch for ${material.sku}: catalogue unit is "${material.unit}", upload specifies "${rate.unit}".`);
    }
    const uniqueKey = `${material.sku.toLowerCase()}|${rate.tier}`;
    if (seen.has(uniqueKey)) errors.push(`Duplicate ${rate.tier} rate for SKU ${material.sku}.`);
    seen.add(uniqueKey);
    return { ...rate, sku: material.sku, materialId: material.id };
  }).filter(Boolean);
  const labourRates = parsed.labourRates || [];
  const labourSeen = new Set();
  for (const rate of labourRates) {
    const key = `${rate.trade.toLowerCase()}|${rate.tier}`;
    if (labourSeen.has(key)) errors.push(`Duplicate ${rate.tier} labour rate for ${rate.trade}.`);
    labourSeen.add(key);
  }
  return {
    rates,
    labourRates,
    warnings: parsed.warnings || [],
    errors: [...new Set(errors)]
  };
}

router.get('/pricing/tiers', auth(), (_req, res) => {
  res.json(PRICING_TIERS.map(({ key, packageTier }) => ({ key, label: packageTier })));
});

router.get('/pricing/versions', auth(PRICE_LIST_EDITOR_ROLES), async (req, res) => {
  const versions = await prisma.priceListVersion.findMany({
    where: { companyId: req.user.companyId || 'default' },
    include: { _count: { select: { materialRates: true, labourRates: true } } },
    orderBy: { version: 'desc' }
  });
  res.json(versions);
});

router.get('/pricing/materials', auth(PRICE_LIST_EDITOR_ROLES), async (req, res) => {
  const companyId = req.user.companyId || 'default';
  const version = await prisma.priceListVersion.findFirst({
    where: { companyId, status: 'PUBLISHED', effectiveAt: { lte: new Date() } },
    include: { materialRates: true },
    orderBy: [{ effectiveAt: 'desc' }, { version: 'desc' }]
  });
  const materials = await prisma.material.findMany({
    where: { companyId, status: 'ACTIVE' },
    orderBy: [{ category: 'asc' }, { name: 'asc' }]
  });
  const ratesBySku = new Map();
  for (const rate of version?.materialRates || []) {
    if (!ratesBySku.has(rate.sku)) ratesBySku.set(rate.sku, []);
    ratesBySku.get(rate.sku).push(rate);
  }
  res.json({
    priceListVersion: version ? { id: version.id, version: version.version, effectiveAt: version.effectiveAt } : null,
    materials: materials.map((material) => ({ ...material, tierRates: ratesBySku.get(material.sku) || [] }))
  });
});

router.post('/pricing/import/preview', auth(PRICE_LIST_EDITOR_ROLES), async (req, res) => {
  const schema = z.object({ fileName: z.string().min(1), fileBase64: z.string().min(1) });
  const parsedFile = schema.safeParse(req.body);
  if (!parsedFile.success) return res.status(400).json({ message: 'A price list file name and content are required.' });
  try {
    const preview = await validateImportedRates(parsedFile.data, req.user.companyId || 'default');
    res.json({
      fileName: parsedFile.data.fileName,
      valid: preview.errors.length === 0,
      rows: preview.rates,
      labourRates: preview.labourRates,
      warnings: preview.warnings,
      errors: preview.errors,
      uniqueMaterials: new Set(preview.rates.map((rate) => rate.sku)).size
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

router.post('/pricing/import/commit', auth(PRICE_LIST_EDITOR_ROLES), async (req, res) => {
  const schema = z.object({
    fileName: z.string().min(1),
    fileBase64: z.string().min(1),
    effectiveAt: z.string().optional()
  });
  const parsedFile = schema.safeParse(req.body);
  if (!parsedFile.success) return res.status(400).json({ message: 'A price list file name and content are required.' });

  try {
    const preview = await validateImportedRates(parsedFile.data, req.user.companyId || 'default');
    if (preview.errors.length) return res.status(400).json({ message: 'Price list validation failed.', errors: preview.errors });
    const requestedEffectiveDate = parsePriceListEffectiveDate(parsedFile.data.effectiveAt);
    if (parsedFile.data.effectiveAt && !requestedEffectiveDate) {
      return res.status(400).json({ message: 'effectiveAt must be a valid date.' });
    }
    const companyId = req.user.companyId || 'default';
    const content = Buffer.from(parsedFile.data.fileBase64.replace(/^data:[^,]*;base64,/, ''), 'base64');
    const version = await prisma.$transaction(async (tx) => {
      const last = await tx.priceListVersion.findFirst({ where: { companyId }, orderBy: { version: 'desc' }, select: { version: true } });
      return tx.priceListVersion.create({
        data: {
          companyId,
          version: (last?.version || 0) + 1,
          status: 'DRAFT',
          effectiveAt: requestedEffectiveDate || new Date(),
          sourceFileName: parsedFile.data.fileName,
          sourceDigest: createHash('sha256').update(content).digest('hex'),
          uploadedById: req.user.id,
          materialRates: { create: preview.rates.map(({ materialId, sku, tier, grade, unit, costRatePaise, wastagePct, gstPct }) => ({ materialId, sku, tier, grade, unit, costRatePaise, wastagePct, gstPct })) },
          labourRates: { create: preview.labourRates.map(({ trade, tier, unit, ratePaise }) => ({ trade, tier, unit, ratePaise })) }
        },
        include: { _count: { select: { materialRates: true, labourRates: true } } }
      });
    });
    await recordAudit(req.user.id, 'PRICE_LIST_IMPORTED', 'PriceListVersion', version.id, `Created draft price list v${version.version} with ${preview.rates.length} tier rates.`);
    res.status(201).json({ ...version, warnings: preview.warnings });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

router.post('/pricing/versions/:id/publish', auth(PRICE_LIST_ADMIN_ROLES), async (req, res) => {
  const companyId = req.user.companyId || 'default';
  const version = await prisma.priceListVersion.findFirst({
    where: { id: req.params.id, companyId },
    include: { materialRates: true, labourRates: true }
  });
  if (!version) return res.status(404).json({ message: 'Price list version not found.' });
  if (version.status !== 'DRAFT') return res.status(409).json({ message: 'Only draft price lists can be published. Published versions are immutable.' });
  if (!version.materialRates.length) return res.status(400).json({ message: 'Cannot publish a price list without material rates.' });
  if (!version.labourRates.length) return res.status(400).json({ message: 'Cannot publish a price list without tiered labour rates.' });

  const tiersBySku = new Map();
  for (const rate of version.materialRates) {
    if (!tiersBySku.has(rate.sku)) tiersBySku.set(rate.sku, new Set());
    tiersBySku.get(rate.sku).add(rate.tier);
  }
  const missing = [];
  for (const [sku, tiers] of tiersBySku) {
    for (const tier of ['Q1', 'Q2', 'Q3']) {
      if (!tiers.has(tier)) missing.push(`${sku}: ${tier}`);
    }
  }
  const labourTiersByTrade = new Map();
  for (const rate of version.labourRates) {
    if (!['day', 'days'].includes(rate.unit.toLowerCase())) {
      missing.push(`${rate.trade}: labour unit must be day or days`);
    }
    if (!labourTiersByTrade.has(rate.trade)) labourTiersByTrade.set(rate.trade, new Set());
    labourTiersByTrade.get(rate.trade).add(rate.tier);
  }
  for (const [trade, tiers] of labourTiersByTrade) {
    for (const tier of ['Q1', 'Q2', 'Q3']) {
      if (!tiers.has(tier)) missing.push(`${trade}: ${tier} labour rate`);
    }
  }
  if (missing.length) return res.status(400).json({ message: 'Price list has incomplete material or day-based labour tier rates.', missing });

  const published = await prisma.priceListVersion.update({
    where: { id: version.id },
    data: { status: 'PUBLISHED', publishedAt: new Date(), publishedById: req.user.id }
  });
  await recordAudit(req.user.id, 'PRICE_LIST_PUBLISHED', 'PriceListVersion', version.id, `Published price list v${version.version}.`);
  res.json(published);
});

router.get('/pricing/config', auth(PRICE_LIST_EDITOR_ROLES), async (req, res) => {
  const key = pricingConfigKey(req.user.companyId || 'default');
  const setting = await prisma.systemSetting.findUnique({ where: { key } });
  res.json(setting?.value || null);
});

router.put('/pricing/config', auth(PRICE_LIST_ADMIN_ROLES), async (req, res) => {
  const schema = z.object({
    pricingMethod: z.enum(['MARKUP', 'TARGET_MARGIN']),
    markupPct: z.coerce.number().min(0).max(1000).optional(),
    targetMarginPct: z.coerce.number().min(0).max(99.99).optional(),
    overheadPct: z.coerce.number().min(0).max(100),
    contingencyPct: z.coerce.number().min(0).max(100),
    taxPct: z.coerce.number().min(0).max(100),
    installationCostPaise: z.number().int().nonnegative(),
    transportCostPaise: z.number().int().nonnegative(),
    otherDirectCostPaise: z.number().int().nonnegative()
  }).superRefine((value, context) => {
    if (value.pricingMethod === 'MARKUP' && value.markupPct === undefined) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['markupPct'], message: 'markupPct is required for MARKUP pricing.' });
    }
    if (value.pricingMethod === 'TARGET_MARGIN' && value.targetMarginPct === undefined) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['targetMarginPct'], message: 'targetMarginPct is required for TARGET_MARGIN pricing.' });
    }
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid pricing configuration.', issues: parsed.error.issues });
  const key = pricingConfigKey(req.user.companyId || 'default');
  const setting = await prisma.systemSetting.upsert({
    where: { key },
    update: { value: parsed.data },
    create: { key, value: parsed.data }
  });
  await recordAudit(req.user.id, 'THREE_TIER_PRICING_CONFIG_UPDATED', 'SystemSetting', key, 'Updated three-tier pricing policy.');
  res.json(setting.value);
});

const generateTierEstimateHandler = async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found or access denied.' });
  const companyId = project.companyId || req.user.companyId || 'default';
  const [fullProject, approvedDesignVersions, priceList, pricingSetting, materials, estimationSetting] = await Promise.all([
    prisma.project.findFirst({ where: { id: project.id, companyId }, include: { rooms: true } }),
    prisma.designVersion.findMany({ where: { projectId: project.id, status: 'APPROVED' }, orderBy: { version: 'desc' } }),
    prisma.priceListVersion.findFirst({
      where: { companyId, status: 'PUBLISHED', effectiveAt: { lte: new Date() } },
      include: { materialRates: true, labourRates: true },
      orderBy: [{ effectiveAt: 'desc' }, { version: 'desc' }]
    }),
    prisma.systemSetting.findUnique({ where: { key: pricingConfigKey(companyId) } }),
    prisma.material.findMany({ where: { companyId, status: 'ACTIVE' }, include: { supplier: { select: { id: true, name: true } } } }),
    prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } })
  ]);
  if (!fullProject) return res.status(404).json({ message: 'Project not found or access denied.' });
  const latestDesignByRoom = new Map();
  for (const design of approvedDesignVersions) {
    const key = design.roomId || 'project-design';
    if (!latestDesignByRoom.has(key)) latestDesignByRoom.set(key, design);
  }
  const designVersions = [...latestDesignByRoom.values()];
  if (!designVersions.length) return res.status(409).json({ message: 'Approve a design version before generating customer estimates.' });
  if (!priceList) return res.status(409).json({ message: 'Publish an effective, validated price list before generating estimates.' });

  const designItems = designVersions.flatMap((design) => {
    const roomName = fullProject.rooms.find((room) => room.id === design.roomId)?.name;
    return Array.isArray(design.canvasData?.items)
      ? design.canvasData.items.filter((item) => item && typeof item === 'object').map((item) => ({ ...item, roomName: item.roomName || roomName }))
      : [];
  });
  const latestDesignVersion = designVersions[0];
  const calculated = calculateThreeTierEstimates({
    project: fullProject,
    rooms: fullProject.rooms,
    designItems,
    materials,
    materialRates: priceList.materialRates,
    labourRates: priceList.labourRates,
    pricingConfig: pricingSetting?.value || null,
    designVersions,
    config: estimationSetting?.value || {}
  });
  const saved = await prisma.$transaction(async (tx) => {
    const rows = [];
    for (const estimate of calculated) {
      const latest = await tx.tierEstimate.findFirst({
        where: { projectId: project.id, tier: estimate.tier },
        orderBy: { revision: 'desc' },
        select: { revision: true }
      });
      rows.push(await tx.tierEstimate.create({
        data: {
          projectId: project.id,
          designVersionId: latestDesignVersion.id,
          priceListVersionId: priceList.id,
          tier: estimate.tier,
          revision: (latest?.revision || 0) + 1,
          status: estimate.status,
          internalCostPaise: estimate.totals?.internalCostPaise ?? null,
          materialCostPaise: estimate.materialCostPaise,
          labourCostPaise: estimate.labourCostPaise,
          sellingPricePaise: estimate.totals?.sellingPricePaise ?? null,
          taxPaise: estimate.totals?.taxPaise ?? null,
          totalPaise: estimate.totals?.totalPaise ?? null,
          calculationSnapshot: estimate.calculationSnapshot,
          missingItems: estimate.missingItems,
          createdById: req.user.id
        }
      }));
    }
    return rows;
  });
  await recordAudit(req.user.id, 'THREE_TIER_ESTIMATES_GENERATED', 'TierEstimate', project.id, `Generated Q1/Q2/Q3 revisions against price list v${priceList.version} and ${designVersions.length} approved design version(s).`);
  res.status(201).json(saved.map((row) => ({
    id: row.id,
    tier: row.tier,
    revision: row.revision,
    status: row.status,
    totalPaise: row.totalPaise,
    missingItems: row.missingItems
  })));
};

router.post('/projects/:id/estimates/generate', auth(['SUPER_ADMIN', 'ADMIN', 'BUSINESS_ADMIN', 'ESTIMATOR', 'PROJECT_MANAGER']), generateTierEstimateHandler);
router.post('/projects/:id/estimates/recalculate', auth(['SUPER_ADMIN', 'ADMIN', 'BUSINESS_ADMIN', 'ESTIMATOR', 'PROJECT_MANAGER']), generateTierEstimateHandler);

router.get('/projects/:id/estimates/compare', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found or access denied.' });
  const estimates = await prisma.tierEstimate.findMany({
    where: { projectId: project.id },
    include: { priceListVersion: { select: { version: true, effectiveAt: true } }, designVersion: { select: { version: true, title: true } } },
    orderBy: { revision: 'desc' }
  });
  const latestByTier = new Map();
  for (const estimate of estimates) {
    if (!latestByTier.has(estimate.tier)) latestByTier.set(estimate.tier, estimate);
  }
  const publicView = isCustomerRole(req.user.role);
  res.json({
    projectId: project.id,
    tiers: PRICING_TIERS.map(({ key, packageTier }) => {
      const estimate = latestByTier.get(key);
      if (!estimate) return { tier: key, label: packageTier, status: 'NOT_AVAILABLE', totalPaise: null };
      const customerBreakdown = estimate.calculationSnapshot?.customerBreakdown || [];
      const response = {
        id: estimate.id,
        tier: key,
        label: packageTier,
        revision: estimate.revision,
        status: estimate.status,
        totalPaise: estimate.totalPaise,
        sellingPricePaise: estimate.sellingPricePaise,
        taxPaise: estimate.taxPaise,
        missingItems: publicView && estimate.status === 'BLOCKED'
          ? ['Pending material, labour, or pricing validation. Contact the design team for an update.']
          : estimate.missingItems,
        priceListVersion: estimate.priceListVersion.version,
        designVersion: estimate.designVersion?.version ?? null,
        roomWise: customerBreakdown,
        createdAt: estimate.createdAt
      };
      if (!publicView) {
        response.internalCostPaise = estimate.internalCostPaise;
        response.materialCostPaise = estimate.materialCostPaise;
        response.labourCostPaise = estimate.labourCostPaise;
        response.calculationSnapshot = estimate.calculationSnapshot;
      }
      return response;
    })
  });
});

router.get('/projects/:id/estimates/:estimateId', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found or access denied.' });
  const estimate = await prisma.tierEstimate.findFirst({
    where: { id: req.params.estimateId, projectId: project.id },
    include: { priceListVersion: { select: { version: true } }, designVersion: { select: { version: true, title: true } } }
  });
  if (!estimate) return res.status(404).json({ message: 'Estimate not found.' });
  const result = {
    id: estimate.id,
    tier: estimate.tier,
    revision: estimate.revision,
    status: estimate.status,
    totalPaise: estimate.totalPaise,
    sellingPricePaise: estimate.sellingPricePaise,
    taxPaise: estimate.taxPaise,
    missingItems: isCustomerRole(req.user.role) && estimate.status === 'BLOCKED'
      ? ['Pending material, labour, or pricing validation. Contact the design team for an update.']
      : estimate.missingItems,
    priceListVersion: estimate.priceListVersion.version,
    designVersion: estimate.designVersion?.version ?? null,
    roomWise: estimate.calculationSnapshot?.customerBreakdown || []
  };
  if (!isCustomerRole(req.user.role)) {
    result.internalCostPaise = estimate.internalCostPaise;
    result.materialCostPaise = estimate.materialCostPaise;
    result.labourCostPaise = estimate.labourCostPaise;
    result.calculationSnapshot = estimate.calculationSnapshot;
  }
  res.json(result);
});

// ── MATERIAL RATE HISTORY & PRICING ───────────────────────────────────────────
router.get('/materials/:id/rate-history', auth(STAFF_ROLES), async (req, res) => {
  const material = await prisma.material.findFirst({ where: { id: req.params.id, companyId: req.user.companyId || 'default' } });
  if (!material) return res.status(404).json({ message: 'Material not found' });
  const history = await prisma.materialRateHistory.findMany({
    where: { materialId: material.id },
    orderBy: { effectiveAt: 'desc' }
  });
  res.json(history);
});

router.post('/materials/:id/update-rate', auth(['SUPER_ADMIN', 'ADMIN', 'PROCUREMENT_MANAGER', 'PROCUREMENT', 'ESTIMATOR']), async (req, res) => {
  const schema = z.object({
    costPrice: z.coerce.number().nonnegative(),
    unitPrice: z.coerce.number().nonnegative(),
    reason: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid material rate values' });

  const existing = await prisma.material.findFirst({ where: { id: req.params.id, companyId: req.user.companyId || 'default' } });
  if (!existing) return res.status(404).json({ message: 'Material not found' });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.materialRateHistory.create({
      data: {
        materialId: existing.id,
        oldCostPrice: existing.costPrice,
        newCostPrice: parsed.data.costPrice,
        oldUnitPrice: existing.unitPrice,
        newUnitPrice: parsed.data.unitPrice,
        changedBy: req.user.name,
        reason: parsed.data.reason || 'Catalog price update'
      }
    });
    return tx.material.update({
      where: { id: existing.id },
      data: { costPrice: parsed.data.costPrice, unitPrice: parsed.data.unitPrice }
    });
  });

  await recordAudit(req.user.id, 'MATERIAL_RATE_UPDATED', 'Material', existing.id, `${existing.sku}: ₹${existing.unitPrice} -> ₹${parsed.data.unitPrice}`);
  res.json(updated);
});

// ── 3D DESIGN COMPONENTS & MATERIAL ASSIGNMENT ────────────────────────────────
router.get('/projects/:id/components', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  const components = await prisma.designComponent.findMany({
    where: { projectId: project.id },
    include: { assignments: { include: { material: { select: { id: true, sku: true, name: true, unitPrice: true, finish: true, textureType: true, swatchColor: true } } } } },
    orderBy: { createdAt: 'asc' }
  });
  res.json(components);
});

router.post('/projects/:id/components/sync', auth(), async (req, res) => {
  const acc = await accessibleProject(req.params.id, req.user);
  if (!acc) return res.status(404).json({ message: 'Project not found' });
  const project = await prisma.project.findUnique({ where: { id: acc.id }, include: { rooms: true } });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const items = Array.isArray(req.body.items) ? req.body.items : [];
  const materials = await prisma.material.findMany({ where: { companyId: project.companyId } });

  const synced = await prisma.$transaction(async (tx) => {
    await tx.designComponent.deleteMany({ where: { projectId: project.id } });
    const created = [];
    for (const it of items) {
      const L = Math.max(0.5, Number(it.wFt || it.lengthFt || 4));
      const W = Math.max(0.4, Number(it.dFt || it.widthFt || 2));
      const H = Math.max(0.5, Number(it.hFt || it.heightFt || 3));
      const area = round2(L * H + L * W);
      const vol = round2(L * W * H);
      const mat = it.materialId ? materials.find((m) => m.id === it.materialId) : null;

      const comp = await tx.designComponent.create({
        data: {
          projectId: project.id,
          roomId: it.roomId || project.rooms?.[0]?.id || null,
          roomName: it.roomName || project.rooms?.[0]?.name || 'Living Room',
          componentKey: String(it.id || `comp-${created.length + 1}`),
          componentType: it.type || it.componentType || 'cabinet',
          name: it.name || 'Modular Unit',
          category: it.category || 'Carpentry',
          lengthFt: L,
          widthFt: W,
          heightFt: H,
          thicknessMm: Number(it.thicknessMm || mat?.thicknessMm || 18),
          surfaceAreaSqft: area,
          volumeCuft: vol,
          piecesCount: Number(it.piecesCount || 1),
          wastagePct: Number(it.wastagePct ?? mat?.wastagePct ?? 5),
          materialId: mat?.id || null,
          finishName: it.finishName || mat?.finish || 'Matte',
          posX: Number(it.xFt || 0),
          posY: Number(it.yFt || 0),
          rotationDeg: Number(it.rotY ?? it.rot ?? 0)
        }
      });

      if (mat) {
        await tx.designMaterialAssignment.create({
          data: {
            componentId: comp.id,
            materialId: mat.id,
            surfaceRole: 'Primary',
            quantityCalculated: area,
            unit: mat.unit,
            costRateSnapshot: mat.costPrice,
            sellRateSnapshot: mat.unitPrice,
            totalCost: round2(area * mat.unitPrice)
          }
        });
      }
      created.push(comp);
    }
    return created;
  });

  await recordAudit(req.user.id, 'DESIGN_COMPONENTS_SYNCED', 'DesignComponent', project.id, `Synced ${synced.length} 3D components`);
  res.json(synced);
});

router.patch('/components/:componentId/material', auth(['SUPER_ADMIN', 'ADMIN', 'DESIGNER', 'ESTIMATOR']), async (req, res) => {
  const schema = z.object({
    materialId: z.string().min(1),
    finishName: z.string().optional(),
    thicknessMm: z.coerce.number().positive().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid material assignment payload' });

  const [comp, mat] = await Promise.all([
    prisma.designComponent.findFirst({ where: { id: req.params.componentId, project: { companyId: req.user.companyId || 'default' } } }),
    prisma.material.findFirst({ where: { id: parsed.data.materialId, companyId: req.user.companyId || 'default' } })
  ]);
  if (!comp || !mat) return res.status(404).json({ message: 'Component or Material not found' });

  const updated = await prisma.$transaction(async (tx) => {
    const c = await tx.designComponent.update({
      where: { id: comp.id },
      data: {
        materialId: mat.id,
        finishName: parsed.data.finishName || mat.finish,
        thicknessMm: parsed.data.thicknessMm || mat.thicknessMm
      }
    });
    await tx.designMaterialAssignment.deleteMany({ where: { componentId: comp.id } });
    await tx.designMaterialAssignment.create({
      data: {
        componentId: comp.id,
        materialId: mat.id,
        surfaceRole: 'Primary',
        quantityCalculated: comp.surfaceAreaSqft,
        unit: mat.unit,
        costRateSnapshot: mat.costPrice,
        sellRateSnapshot: mat.unitPrice,
        totalCost: round2(comp.surfaceAreaSqft * mat.unitPrice)
      }
    });
    return c;
  });

  await recordAudit(req.user.id, 'COMPONENT_MATERIAL_CHANGED', 'DesignComponent', comp.id, `${comp.name} -> ${mat.name}`);
  res.json(updated);
});

// ── GEOMETRY QUANTITY, BOM & BOQ ENGINES ──────────────────────────────────────
async function loadProjectEngineeringContext(projectId) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { rooms: true, designs: { orderBy: { version: 'desc' }, take: 1 }, customer: true }
  });
  const [materials, configSetting, components] = await Promise.all([
    prisma.material.findMany({ where: { companyId: project.companyId }, include: { supplier: { select: { id: true, name: true } } } }),
    prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } }),
    prisma.designComponent.findMany({ where: { projectId } })
  ]);
  return { project, materials, config: configSetting?.value || {}, components };
}

router.post('/projects/:id/calculate-quantities', auth(), async (req, res) => {
  const acc = await accessibleProject(req.params.id, req.user);
  if (!acc) return res.status(404).json({ message: 'Project not found' });

  const ctx = await loadProjectEngineeringContext(acc.id);
  const designItems = req.body.items || ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: req.body.packageType || ctx.project.packageTier || 'Standard'
  });
  res.json(calc);
});

router.get('/projects/:id/bom', auth(), async (req, res) => {
  const acc = await accessibleProject(req.params.id, req.user);
  if (!acc) return res.status(404).json({ message: 'Project not found' });
  const isCustomer = isCustomerRole(req.user.role);
  const items = await prisma.bOMItem.findMany({
    where: { projectId: acc.id },
    orderBy: [{ revision: 'desc' }, { roomName: 'asc' }, { componentName: 'asc' }]
  });
  res.json(isCustomer ? items.map(({ costRate, supplierName, ...rest }) => rest) : items);
});

router.post('/projects/:id/bom/generate', auth(['SUPER_ADMIN', 'ADMIN', 'DESIGNER', 'ESTIMATOR', 'PROJECT_MANAGER']), async (req, res) => {
  const ctx = await loadProjectEngineeringContext(req.params.id);
  if (!ctx.project) return res.status(404).json({ message: 'Project not found' });

  const designItems = req.body.items || ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: req.body.packageType || ctx.project.packageTier || 'Standard'
  });

  const latest = await prisma.bOMItem.findFirst({ where: { projectId: ctx.project.id }, orderBy: { revision: 'desc' } });
  const revision = (latest?.revision || 0) + 1;

  const created = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const row of calc.bomRows) {
      out.push(await tx.bOMItem.create({ data: { ...row, projectId: ctx.project.id, revision } }));
    }
    return out;
  });

  await recordAudit(req.user.id, 'BOM_GENERATED', 'BOMItem', ctx.project.id, `Rev v${revision}: ${created.length} material items`);
  res.status(201).json({ revision, items: created, summary: calc.summary });
});

router.patch('/bom/:bomId', auth(['SUPER_ADMIN', 'ADMIN', 'ESTIMATOR']), async (req, res) => {
  const existing = await prisma.bOMItem.findUnique({ where: { id: req.params.bomId } });
  if (!existing) return res.status(404).json({ message: 'BOM row not found' });
  const baseQty = Math.max(0, Number(req.body.baseQty ?? existing.baseQty));
  const wastagePct = Math.max(0, Number(req.body.wastagePct ?? existing.wastagePct));
  const sellingRate = Math.max(0, Number(req.body.sellingRate ?? existing.sellingRate));
  const finalQty = round2(baseQty * (1 + wastagePct / 100));
  const totalCost = round2(finalQty * sellingRate);
  const requiredBuyQty = round2(Math.max(0, finalQty - existing.availableStock));

  const upd = await prisma.bOMItem.update({
    where: { id: existing.id },
    data: { baseQty, wastagePct, finalQty, sellingRate, totalCost, requiredBuyQty, isApproved: req.body.isApproved ?? existing.isApproved }
  });
  res.json(upd);
});

router.post('/projects/:id/bom/create-pr', auth(['SUPER_ADMIN', 'ADMIN', 'ESTIMATOR', 'PROCUREMENT_MANAGER', 'PROCUREMENT', 'PROJECT_MANAGER']), async (req, res) => {
  const bomItems = await prisma.bOMItem.findMany({ where: { projectId: req.params.id } });
  const shortfall = bomItems.filter((b) => b.requiredBuyQty > 0);
  const sourceList = shortfall.length ? shortfall : bomItems;
  if (!sourceList.length) return res.status(400).json({ message: 'Generate a BOM first before creating a Purchase Request.' });

  const prItems = sourceList.slice(0, 25).map((b) => ({
    sku: b.sku || '',
    name: b.materialName,
    qty: Math.max(1, b.requiredBuyQty > 0 ? b.requiredBuyQty : b.finalQty),
    unit: b.unit,
    estRate: b.costRate || b.sellingRate * 0.8
  }));
  const estimatedTotal = round2(prItems.reduce((s, i) => s + i.qty * i.estRate, 0));

  const pr = await prisma.purchaseRequest.create({
    data: {
      prNumber: makeDocNumber('PR'),
      projectId: req.params.id,
      requestedBy: req.user.name,
      items: prItems,
      estimatedTotal,
      priority: 'HIGH',
      status: 'PENDING',
      notes: 'Auto-generated from Approved Project BOM'
    }
  });
  await recordAudit(req.user.id, 'BOM_PR_CREATED', 'PurchaseRequest', pr.id, `${pr.prNumber} ₹${estimatedTotal}`);
  res.status(201).json(pr);
});

router.get('/projects/:id/boq', auth(), async (req, res) => {
  const acc = await accessibleProject(req.params.id, req.user);
  if (!acc) return res.status(404).json({ message: 'Project not found' });
  res.json(await prisma.bOQItem.findMany({ where: { projectId: acc.id }, orderBy: [{ revision: 'desc' }, { itemNumber: 'asc' }] }));
});

router.post('/projects/:id/boq/generate', auth(['SUPER_ADMIN', 'ADMIN', 'DESIGNER', 'ESTIMATOR', 'PROJECT_MANAGER']), async (req, res) => {
  const ctx = await loadProjectEngineeringContext(req.params.id);
  if (!ctx.project) return res.status(404).json({ message: 'Project not found' });

  const designItems = req.body.items || ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: req.body.packageType || ctx.project.packageTier || 'Standard'
  });

  const latest = await prisma.bOQItem.findFirst({ where: { projectId: ctx.project.id }, orderBy: { revision: 'desc' } });
  const revision = (latest?.revision || 0) + 1;

  const created = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const row of calc.boqRows) {
      out.push(await tx.bOQItem.create({ data: { ...row, projectId: ctx.project.id, revision } }));
    }
    return out;
  });

  await recordAudit(req.user.id, 'BOQ_GENERATED', 'BOQItem', ctx.project.id, `Rev v${revision}: ${created.length} work items`);
  res.status(201).json({ revision, items: created, summary: calc.summary });
});

router.patch('/boq/:boqId', auth(['SUPER_ADMIN', 'ADMIN', 'ESTIMATOR']), async (req, res) => {
  const existing = await prisma.bOQItem.findUnique({ where: { id: req.params.boqId } });
  if (!existing) return res.status(404).json({ message: 'BOQ line item not found' });
  if (existing.isLocked) return res.status(409).json({ message: 'Approved BOQ revision is locked and immutable. Generate a new revision.' });

  const quantity = Math.max(0, Number(req.body.quantity ?? existing.quantity));
  const matRate = Math.max(0, Number(req.body.matRate ?? existing.matRate));
  const labRate = Math.max(0, Number(req.body.labRate ?? existing.labRate));
  const equipRate = Math.max(0, Number(req.body.equipRate ?? existing.equipRate));
  const transportRate = Math.max(0, Number(req.body.transportRate ?? existing.transportRate));
  const gstPct = Math.max(0, Number(req.body.gstPct ?? existing.gstPct));
  const amount = round2(quantity * (matRate + labRate + equipRate + transportRate));
  const totalWithGst = round2(amount * (1 + gstPct / 100));

  const upd = await prisma.bOQItem.update({
    where: { id: existing.id },
    data: { quantity, matRate, labRate, equipRate, transportRate, gstPct, amount, totalWithGst }
  });
  await recordAudit(req.user.id, 'BOQ_ITEM_UPDATED', 'BOQItem', existing.id, `${existing.description} -> ₹${amount}`);
  res.json(upd);
});

router.post('/projects/:id/boq/lock', auth(['SUPER_ADMIN', 'ADMIN', 'ESTIMATOR']), async (req, res) => {
  const updated = await prisma.bOQItem.updateMany({ where: { projectId: req.params.id }, data: { isLocked: true } });
  await recordAudit(req.user.id, 'BOQ_LOCKED', 'BOQItem', req.params.id, `Locked ${updated.count} BOQ rows`);
  res.json({ lockedCount: updated.count });
});

// ── LABOUR REQUIREMENTS, WORK LOGS & ESTIMATE VS ACTUAL COSTING ───────────────
router.get('/labour/rate-cards', auth(WORKFORCE_ROLES), async (_req, res) => {
  res.json(await prisma.labourRateCard.findMany({ orderBy: { trade: 'asc' } }));
});

router.get('/labour/requirements/:projectId', auth(WORKFORCE_ROLES), async (req, res) => {
  res.json(await prisma.labourRequirement.findMany({ where: { projectId: req.params.projectId }, orderBy: { createdAt: 'asc' } }));
});

router.post('/labour/requirements/:projectId/generate', auth(WORKFORCE_ROLES), async (req, res) => {
  const ctx = await loadProjectEngineeringContext(req.params.projectId);
  if (!ctx.project) return res.status(404).json({ message: 'Project not found' });

  const designItems = ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: ctx.project.packageTier || 'Standard'
  });

  const created = await prisma.$transaction(async (tx) => {
    await tx.labourRequirement.deleteMany({ where: { projectId: ctx.project.id } });
    const rows = [];
    for (const lr of calc.labourRequirements) {
      rows.push(await tx.labourRequirement.create({ data: { ...lr, projectId: ctx.project.id } }));
    }
    return rows;
  });

  await recordAudit(req.user.id, 'LABOUR_PLAN_GENERATED', 'LabourRequirement', ctx.project.id, `Generated ${created.length} trade plans`);
  res.status(201).json(created);
});

router.get('/labour/cost-comparison/:projectId', auth(WORKFORCE_ROLES), async (req, res) => {
  const [reqs, payments] = await Promise.all([
    prisma.labourRequirement.findMany({ where: { projectId: req.params.projectId } }),
    prisma.labourPayment.findMany({ where: { projectId: req.params.projectId, paymentType: 'WAGE' }, include: { worker: true } })
  ]);
  const estimatedTotal = round2(reqs.reduce((s, r) => s + r.estimatedCost, 0));
  const actualTotal = round2(payments.reduce((s, p) => s + p.netPaid, 0));
  res.json({
    estimatedTotal,
    actualTotal,
    variance: round2(estimatedTotal - actualTotal),
    requirements: reqs,
    payments
  });
});

router.get('/labour/work-logs', auth(WORKFORCE_ROLES), async (req, res) => {
  const { projectId } = req.query;
  res.json(await prisma.labourWorkLog.findMany({
    where: projectId ? { projectId: String(projectId) } : {},
    include: { worker: { select: { name: true, workerCode: true, skillType: true } }, project: { select: { name: true, projectNumber: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100
  }));
});

router.post('/labour/work-logs', auth(WORKFORCE_ROLES), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    workerId: z.string().min(1),
    workDate: z.string().default(new Date().toISOString().slice(0, 10)),
    trade: z.string().min(2),
    taskSummary: z.string().min(2),
    hoursWorked: z.coerce.number().positive().default(8),
    outputQty: z.coerce.number().nonnegative().default(0),
    outputUnit: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid labour work log' });

  const log = await prisma.labourWorkLog.create({
    data: { ...parsed.data, verifiedBy: req.user.name }
  });
  res.status(201).json(log);
});

// ── CENTRAL PROJECT COSTING ENGINE ────────────────────────────────────────────
router.get('/projects/:id/costing', auth(), requirePermission('projects', 'VIEW'), async (req, res) => {
  if (isCustomerRole(req.user.role)) {
    return res.status(403).json({ message: 'Internal project costing is restricted to studio staff.' });
  }
  const project = await accessibleProject(req.params.id, req.user, 'projects', 'VIEW');
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const [boqItems, bomItems, labourRequirements, labourPayments, purchaseOrders, vendorPayments, expenses, invoices, configSetting] = await Promise.all([
    prisma.bOQItem.findMany({ where: { projectId: project.id } }),
    prisma.bOMItem.findMany({ where: { projectId: project.id } }),
    prisma.labourRequirement.findMany({ where: { projectId: project.id } }),
    prisma.labourPayment.findMany({ where: { projectId: project.id } }),
    prisma.purchaseOrder.findMany({ where: { projectId: project.id } }),
    prisma.vendorPayment.findMany({ where: { projectId: project.id } }),
    prisma.expense.findMany({ where: { projectId: project.id } }),
    prisma.invoice.findMany({ where: { projectId: project.id } }),
    prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } })
  ]);

  const costing = computeProjectCosting({
    project,
    boqItems,
    bomItems,
    labourRequirements,
    labourPayments,
    purchaseOrders,
    vendorPayments,
    expenses,
    invoices,
    config: configSetting?.value || {},
    gstType: req.query.gstType === 'IGST' ? 'IGST' : 'CGST_SGST',
    discount: Number(req.query.discount || 0)
  });

  res.json(costing);
});

router.post('/projects/:id/costing/revisions', auth(FINANCE_ROLES.concat(['ESTIMATOR', 'PROJECT_MANAGER'])), async (req, res) => {
  const project = await prisma.project.findUnique({ where: { id: req.params.id } });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const [boqItems, bomItems, labourRequirements, labourPayments, purchaseOrders, vendorPayments, expenses, invoices, configSetting, prev] = await Promise.all([
    prisma.bOQItem.findMany({ where: { projectId: project.id } }),
    prisma.bOMItem.findMany({ where: { projectId: project.id } }),
    prisma.labourRequirement.findMany({ where: { projectId: project.id } }),
    prisma.labourPayment.findMany({ where: { projectId: project.id } }),
    prisma.purchaseOrder.findMany({ where: { projectId: project.id } }),
    prisma.vendorPayment.findMany({ where: { projectId: project.id } }),
    prisma.expense.findMany({ where: { projectId: project.id } }),
    prisma.invoice.findMany({ where: { projectId: project.id } }),
    prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } }),
    prisma.costRevision.findFirst({ where: { projectId: project.id }, orderBy: { revision: 'desc' } })
  ]);

  const costing = computeProjectCosting({
    project, boqItems, bomItems, labourRequirements, labourPayments, purchaseOrders, vendorPayments, expenses, invoices,
    config: configSetting?.value || {}, gstType: req.body.gstType || 'CGST_SGST', discount: Number(req.body.discount || 0)
  });

  const est = costing.estimated;
  const rev = await prisma.costRevision.create({
    data: {
      projectId: project.id,
      revision: (prev?.revision || 0) + 1,
      materialCost: est.materialCost,
      labourCost: est.labourCost,
      equipmentCost: est.equipmentCost,
      transportCost: est.transportCost,
      designFee: est.designFee,
      pmFee: est.pmFee,
      overheadCost: est.overheadCost,
      contingencyCost: est.contingencyCost,
      discount: est.discount,
      taxableValue: est.taxableValue,
      gstType: est.gstType,
      gstAmount: est.gstAmount,
      finalValue: est.finalValue,
      contractorCost: costing.actual.contractorCost,
      otherDirectCost: costing.actual.actualExpenses,
      notes: req.body.notes || 'Saved central costing revision',
      createdBy: req.user.name
    }
  });
  await recordAudit(req.user.id, 'COST_REVISION_SAVED', 'CostRevision', rev.id, `v${rev.revision} ₹${rev.finalValue}`);
  res.status(201).json(rev);
});

// ── GENUINE 12-SHEET EXCEL WORKBOOK EXPORT ────────────────────────────────────
router.post('/projects/:id/export/excel', auth(), requirePermission('projects', 'EXPORT'), async (req, res) => {
  const scoped = await accessibleProject(req.params.id, req.user, 'projects', 'EXPORT');
  if (!scoped) return res.status(404).json({ message: 'Project not found' });
  const ctx = await loadProjectEngineeringContext(req.params.id);
  if (!ctx.project) return res.status(404).json({ message: 'Project not found' });

  const [bomDb, boqDb, workers, attendance, labourPayments, purchaseOrders, vendorPayments, expenses, invoices, quotation] = await Promise.all([
    prisma.bOMItem.findMany({ where: { projectId: ctx.project.id }, orderBy: { createdAt: 'asc' } }),
    prisma.bOQItem.findMany({ where: { projectId: ctx.project.id }, orderBy: { itemNumber: 'asc' } }),
    prisma.labourWorker.findMany({ where: { companyId: req.user.companyId || 'default' }, orderBy: { workerCode: 'asc' } }),
    prisma.labourAttendance.findMany({ where: { projectId: ctx.project.id }, include: { worker: { select: { workerCode: true, name: true } } }, orderBy: { attendanceDate: 'desc' } }),
    prisma.labourPayment.findMany({ where: { projectId: ctx.project.id }, include: { worker: { select: { name: true } } }, orderBy: { paidDate: 'desc' } }),
    prisma.purchaseOrder.findMany({ where: { projectId: ctx.project.id } }),
    prisma.vendorPayment.findMany({ where: { projectId: ctx.project.id } }),
    prisma.expense.findMany({ where: { projectId: ctx.project.id } }),
    prisma.invoice.findMany({ where: { projectId: ctx.project.id } }),
    prisma.proposal.findFirst({ where: { projectId: ctx.project.id }, orderBy: { version: 'desc' } })
  ]);

  const designItems = ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: ctx.project.packageTier || 'Standard'
  });

  const bomRows = bomDb.length ? bomDb : calc.bomRows;
  const boqRows = boqDb.length ? boqDb : calc.boqRows;

  const costing = computeProjectCosting({
    project: ctx.project,
    boqItems: boqRows,
    bomItems: bomRows,
    labourRequirements: calc.labourRequirements,
    labourPayments,
    purchaseOrders,
    vendorPayments,
    expenses,
    invoices,
    config: ctx.config
  });

  const wb = await buildProjectExcelWorkbook({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components.length ? ctx.components : calc.scheduleRows,
    materials: ctx.materials,
    bomRows,
    boqRows,
    labourRequirements: calc.labourRequirements,
    workers,
    labourPayments,
    costing,
    quotation,
    company: ctx.config
  });

  const fileName = `DEZINE_STREET_${ctx.project.projectNumber}_Workbook.xlsx`;
  const buffer = await wb.xlsx.writeBuffer();

  await prisma.excelExportLog.create({
    data: {
      projectId: ctx.project.id,
      exportedBy: req.user.name,
      fileName,
      sheets: 12,
      totalValue: costing.estimated.finalValue
    }
  });
  await recordAudit(req.user.id, 'EXCEL_EXPORTED', 'ExcelExportLog', ctx.project.id, fileName);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(Buffer.from(buffer));
});

// ── MODULE 14 STANDARDIZED REST ALIASES & PACKAGE COMPARISON ──────────────────
router.post('/bom/generate', auth(['SUPER_ADMIN', 'ADMIN', 'BUSINESS_ADMIN', 'DESIGNER', 'INTERIOR_DESIGNER', 'ESTIMATOR', 'PROJECT_MANAGER']), async (req, res) => {
  const projectId = req.body?.projectId;
  if (!projectId) return res.status(400).json({ message: 'projectId is required.' });
  const ctx = await loadProjectEngineeringContext(projectId);
  if (!ctx.project) return res.status(404).json({ message: 'Project not found.' });

  const designItems = req.body.items || ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: req.body.packageType === 'Basic' ? 'Economy' : (req.body.packageType || ctx.project.packageTier || 'Standard')
  });

  const latest = await prisma.bOMItem.findFirst({ where: { projectId: ctx.project.id }, orderBy: { revision: 'desc' } });
  const revision = (latest?.revision || 0) + 1;

  const created = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const row of calc.bomRows) {
      out.push(await tx.bOMItem.create({ data: { ...row, projectId: ctx.project.id, revision } }));
    }
    return out;
  });

  await recordAudit(req.user.id, 'BOM_GENERATED', 'BOMItem', ctx.project.id, `Rev v${revision}: ${created.length} items`);
  res.status(201).json({ revision, items: created, summary: calc.summary, warnings: calc.warnings });
});

router.get('/bom/:projectId', auth(), async (req, res) => {
  const acc = await accessibleProject(req.params.projectId, req.user);
  if (!acc) return res.status(404).json({ message: 'Project not found.' });
  const isCustomer = isCustomerRole(req.user.role);
  const items = await prisma.bOMItem.findMany({
    where: { projectId: acc.id },
    orderBy: [{ revision: 'desc' }, { roomName: 'asc' }, { componentName: 'asc' }]
  });
  res.json(isCustomer ? items.map(({ costRate, supplierName, ...rest }) => rest) : items);
});

router.post('/boq/generate', auth(['SUPER_ADMIN', 'ADMIN', 'BUSINESS_ADMIN', 'DESIGNER', 'INTERIOR_DESIGNER', 'ESTIMATOR', 'PROJECT_MANAGER']), async (req, res) => {
  const projectId = req.body?.projectId;
  if (!projectId) return res.status(400).json({ message: 'projectId is required.' });
  const ctx = await loadProjectEngineeringContext(projectId);
  if (!ctx.project) return res.status(404).json({ message: 'Project not found.' });

  const designItems = req.body.items || ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: req.body.packageType === 'Basic' ? 'Economy' : (req.body.packageType || ctx.project.packageTier || 'Standard')
  });

  const latest = await prisma.bOQItem.findFirst({ where: { projectId: ctx.project.id }, orderBy: { revision: 'desc' } });
  const revision = (latest?.revision || 0) + 1;

  const created = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const row of calc.boqRows) {
      out.push(await tx.bOQItem.create({ data: { ...row, projectId: ctx.project.id, revision } }));
    }
    return out;
  });

  await recordAudit(req.user.id, 'BOQ_GENERATED', 'BOQItem', ctx.project.id, `Rev v${revision}: ${created.length} items`);
  res.status(201).json({ revision, items: created, summary: calc.summary, warnings: calc.warnings });
});

router.get('/boq/:projectId', auth(), async (req, res) => {
  const acc = await accessibleProject(req.params.projectId, req.user);
  if (!acc) return res.status(404).json({ message: 'Project not found.' });
  const items = await prisma.bOQItem.findMany({
    where: { projectId: acc.id },
    orderBy: [{ revision: 'desc' }, { itemNumber: 'asc' }]
  });
  res.json(items);
});

async function buildFullCostingPayload(projectId, opts = {}) {
  const ctx = await loadProjectEngineeringContext(projectId);
  if (!ctx.project) return null;

  const [bomDb, boqDb, labourReqs, labourPayments, purchaseOrders, vendorPayments, expenses, invoices] = await Promise.all([
    prisma.bOMItem.findMany({ where: { projectId: ctx.project.id } }),
    prisma.bOQItem.findMany({ where: { projectId: ctx.project.id } }),
    prisma.labourRequirement.findMany({ where: { projectId: ctx.project.id } }),
    prisma.labourPayment.findMany({ where: { projectId: ctx.project.id } }),
    prisma.purchaseOrder.findMany({ where: { projectId: ctx.project.id } }),
    prisma.vendorPayment.findMany({ where: { projectId: ctx.project.id } }),
    prisma.expense.findMany({ where: { projectId: ctx.project.id } }),
    prisma.invoice.findMany({ where: { projectId: ctx.project.id } })
  ]);

  const designItems = ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: opts.packageTier || ctx.project.packageTier || 'Standard'
  });

  const activeBoq = boqDb.length ? boqDb : calc.boqRows;
  const activeBom = bomDb.length ? bomDb : calc.bomRows;
  const activeLab = labourReqs.length ? labourReqs : calc.labourRequirements;

  const costing = computeProjectCosting({
    project: ctx.project,
    boqItems: activeBoq,
    bomItems: activeBom,
    labourRequirements: activeLab,
    labourPayments,
    purchaseOrders,
    vendorPayments,
    expenses,
    invoices,
    config: ctx.config,
    gstType: opts.gstType || 'CGST_SGST',
    overheadPct: opts.overheadPct ?? 4,
    contingencyPct: opts.contingencyPct ?? 3,
    discount: opts.discount ?? 0
  });

  // Room-wise breakdown
  const roomMap = {};
  for (const row of activeBoq) {
    const rm = row.roomName || 'General';
    if (!roomMap[rm]) roomMap[rm] = { roomName: rm, materialCost: 0, labourCost: 0, otherCharges: 0, total: 0 };
    const matC = round2(Number(row.quantity || 0) * Number(row.matRate || 0));
    const labC = round2(Number(row.quantity || 0) * Number(row.labRate || 0));
    const othC = round2(Number(row.quantity || 0) * (Number(row.equipRate || 0) + Number(row.transportRate || 0)));
    roomMap[rm].materialCost = round2(roomMap[rm].materialCost + matC);
    roomMap[rm].labourCost = round2(roomMap[rm].labourCost + labC);
    roomMap[rm].otherCharges = round2(roomMap[rm].otherCharges + othC);
    roomMap[rm].total = round2(roomMap[rm].total + Number(row.amount || matC + labC + othC));
  }

  // Q1 (Standard) / Q2 (Premium) / Q3 (Luxury) independent calculation using distinct material, hardware & labour rate tables
  const packages = [
    { code: 'Q1', tier: 'Q1 — Standard', key: 'Standard' },
    { code: 'Q2', tier: 'Q2 — Premium', key: 'Premium' },
    { code: 'Q3', tier: 'Q3 — Luxury', key: 'Luxury' }
  ].map((p) => {
    const pCalc = calculateProjectQuantities({
      project: ctx.project,
      rooms: ctx.project.rooms,
      components: ctx.components,
      designItems,
      materials: ctx.materials,
      config: ctx.config,
      packageTier: p.key
    });
    const pCost = computeProjectCosting({
      project: ctx.project,
      boqItems: pCalc.boqRows,
      bomItems: pCalc.bomRows,
      labourRequirements: pCalc.labourRequirements,
      config: ctx.config
    });
    return {
      code: p.code,
      tier: p.tier,
      packageKey: p.key,
      spec: pCalc.packageProfile.description,
      materialSpec: pCalc.packageProfile.materialSpec,
      furnitureSpec: pCalc.packageProfile.furnitureSpec,
      bomCount: pCalc.bomRows.length,
      boqCount: pCalc.boqRows.length,
      materialCost: pCost.estimated.materialCost,
      labourCost: pCost.estimated.labourCost,
      installationCharges: pCost.estimated.equipmentCost,
      transportationCharges: pCost.estimated.transportCost,
      otherCharges: round2(pCost.estimated.designFee + pCost.estimated.pmFee + pCost.estimated.overheadCost + pCost.estimated.contingencyCost),
      taxableValue: pCost.estimated.taxableValue,
      gstAmount: pCost.estimated.gstAmount,
      finalValue: pCost.estimated.finalValue
    };
  });

  return {
    projectId: ctx.project.id,
    projectName: ctx.project.name,
    costing,
    roomWise: Object.values(roomMap),
    labourWise: activeLab,
    packages,
    warnings: calc.warnings
  };
}

router.post('/costing/calculate', auth(), async (req, res) => {
  const projectId = req.body?.projectId;
  if (!projectId) return res.status(400).json({ message: 'projectId is required.' });
  const acc = await accessibleProject(projectId, req.user);
  if (!acc) return res.status(403).json({ message: 'Access denied to this project.' });
  const data = await buildFullCostingPayload(acc.id, req.body || {});
  if (!data) return res.status(404).json({ message: 'Project not found.' });
  res.json(data);
});

router.get('/costing/:projectId', auth(), async (req, res) => {
  const acc = await accessibleProject(req.params.projectId, req.user);
  if (!acc) return res.status(403).json({ message: 'Access denied to this project.' });
  const data = await buildFullCostingPayload(acc.id, {});
  if (!data) return res.status(404).json({ message: 'Project not found.' });
  res.json(data);
});

router.post('/reports/excel', auth(), async (req, res) => {
  const projectId = req.body?.projectId;
  if (!projectId) return res.status(400).json({ message: 'projectId is required.' });
  const acc = await accessibleProject(projectId, req.user);
  if (!acc) return res.status(403).json({ message: 'Access denied.' });

  const ctx = await loadProjectEngineeringContext(acc.id);
  const [bomDb, boqDb, workers, labourPayments, purchaseOrders, vendorPayments, expenses, invoices, quotation] = await Promise.all([
    prisma.bOMItem.findMany({ where: { projectId: ctx.project.id }, orderBy: { createdAt: 'asc' } }),
    prisma.bOQItem.findMany({ where: { projectId: ctx.project.id }, orderBy: { itemNumber: 'asc' } }),
    prisma.labourWorker.findMany({ where: { companyId: req.user.companyId || 'default' }, orderBy: { workerCode: 'asc' } }),
    prisma.labourPayment.findMany({ where: { projectId: ctx.project.id }, include: { worker: { select: { name: true } } } }),
    prisma.purchaseOrder.findMany({ where: { projectId: ctx.project.id } }),
    prisma.vendorPayment.findMany({ where: { projectId: ctx.project.id } }),
    prisma.expense.findMany({ where: { projectId: ctx.project.id } }),
    prisma.invoice.findMany({ where: { projectId: ctx.project.id } }),
    prisma.proposal.findFirst({ where: { projectId: ctx.project.id }, orderBy: { version: 'desc' } })
  ]);

  const designItems = ctx.project.designs?.[0]?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: ctx.project.packageTier || 'Standard'
  });

  const bomRows = bomDb.length ? bomDb : calc.bomRows;
  const boqRows = boqDb.length ? boqDb : calc.boqRows;
  const costing = computeProjectCosting({
    project: ctx.project,
    boqItems: boqRows,
    bomItems: bomRows,
    labourRequirements: calc.labourRequirements,
    labourPayments,
    purchaseOrders,
    vendorPayments,
    expenses,
    invoices,
    config: ctx.config
  });

  const wb = await buildProjectExcelWorkbook({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components.length ? ctx.components : calc.scheduleRows,
    materials: ctx.materials,
    bomRows,
    boqRows,
    labourRequirements: calc.labourRequirements,
    workers,
    labourPayments,
    costing,
    quotation,
    company: ctx.config
  });

  const fileName = `DEZINE_STREET_${ctx.project.projectNumber}_12Sheet_Report.xlsx`;
  const buffer = await wb.xlsx.writeBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(Buffer.from(buffer));
});

router.post('/reports/pdf', auth(), async (req, res) => {
  const projectId = req.body?.projectId;
  const reportType = String(req.body?.reportType || 'quotation');
  if (!projectId) return res.status(400).json({ message: 'projectId is required.' });
  const acc = await accessibleProject(projectId, req.user);
  if (!acc) return res.status(403).json({ message: 'Access denied.' });

  const ctx = await loadProjectEngineeringContext(acc.id);
  const [bomDb, boqDb, floorPlan, invoices, purchaseOrders, vendorPayments, labourPayments, expenses, workOrders] = await Promise.all([
    prisma.bOMItem.findMany({ where: { projectId: ctx.project.id }, orderBy: { createdAt: 'asc' } }),
    prisma.bOQItem.findMany({ where: { projectId: ctx.project.id }, orderBy: { itemNumber: 'asc' } }),
    prisma.floorPlan.findFirst({ where: { projectId: ctx.project.id }, include: { rooms: true }, orderBy: { createdAt: 'desc' } }),
    prisma.invoice.findMany({ where: { projectId: ctx.project.id } }),
    prisma.purchaseOrder.findMany({ where: { projectId: ctx.project.id } }),
    prisma.vendorPayment.findMany({ where: { projectId: ctx.project.id } }),
    prisma.labourPayment.findMany({ where: { projectId: ctx.project.id } }),
    prisma.expense.findMany({ where: { projectId: ctx.project.id } }),
    prisma.workOrder.findMany({ where: { projectId: ctx.project.id }, include: { lineItems: true }, orderBy: { createdAt: 'desc' } })
  ]);

  const designVersion = ctx.project.designs?.[0] || null;
  const designItems = designVersion?.canvasData?.items || [];
  const calc = calculateProjectQuantities({
    project: ctx.project,
    rooms: ctx.project.rooms,
    components: ctx.components,
    designItems,
    materials: ctx.materials,
    config: ctx.config,
    packageTier: ctx.project.packageTier || 'Standard'
  });

  const bomRows = bomDb.length ? bomDb : calc.bomRows;
  const boqRows = boqDb.length ? boqDb : calc.boqRows;
  const costing = computeProjectCosting({
    project: ctx.project,
    boqItems: boqRows,
    bomItems: bomRows,
    labourRequirements: calc.labourRequirements,
    labourPayments,
    purchaseOrders,
    vendorPayments,
    expenses,
    invoices,
    config: ctx.config
  });

  const pdfBuffer = await buildProjectPdfBuffer({
    reportType,
    project: ctx.project,
    rooms: ctx.project.rooms,
    bomRows,
    boqRows,
    labourRequirements: calc.labourRequirements,
    workOrders,
    costing,
    floorPlan,
    designVersion,
    company: ctx.config
  });

  const fileName = `DEZINE_STREET_${ctx.project.projectNumber}_${reportType}.pdf`;
  await recordAudit(req.user.id, 'PDF_REPORT_EXPORTED', 'Project', ctx.project.id, fileName);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(pdfBuffer);
});

export default router;
