import express from 'express';
import { z } from 'zod';
import { auth, recordAudit, accessibleProject, requirePermission } from '../middleware/auth.js';
import { prisma, STAFF_ROLES, WORKFORCE_ROLES, FINANCE_ROLES, isCustomerRole, makeDocNumber } from '../utils/roles.js';
import { calculateProjectQuantities, round2 } from '../services/quantityEngine.js';
import { computeProjectCosting } from '../services/costingEngine.js';
import { buildProjectExcelWorkbook } from '../services/excelExportService.js';
import { buildProjectPdfBuffer } from '../services/pdfReportService.js';

const router = express.Router();

// ── MATERIAL RATE HISTORY & PRICING ───────────────────────────────────────────
router.get('/materials/:id/rate-history', auth(STAFF_ROLES), async (req, res) => {
  const history = await prisma.materialRateHistory.findMany({
    where: { materialId: req.params.id },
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

  const existing = await prisma.material.findUnique({ where: { id: req.params.id } });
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
  const materials = await prisma.material.findMany();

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
    prisma.designComponent.findUnique({ where: { id: req.params.componentId } }),
    prisma.material.findUnique({ where: { id: parsed.data.materialId } })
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
  const [project, materials, configSetting, components] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      include: { rooms: true, designs: { orderBy: { version: 'desc' }, take: 1 }, customer: true }
    }),
    prisma.material.findMany({ include: { supplier: { select: { id: true, name: true } } } }),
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
    prisma.labourWorker.findMany({ orderBy: { workerCode: 'asc' } }),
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

  // BASIC / STANDARD / PREMIUM side-by-side comparison
  const packages = [
    { tier: 'BASIC', key: 'Economy', spec: 'Standard BWP/MDF materials, economical hardware, matte laminate finish' },
    { tier: 'STANDARD', key: 'Standard', spec: 'BWP 710 Plywood, Merino matte laminate, Hettich soft-close hardware, cove LED lighting' },
    { tier: 'PREMIUM', key: 'Premium', spec: 'Designer veneer/acrylic finish, Hafele premium hardware, KalingaStone quartz, architectural lighting' }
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
      tier: p.tier,
      spec: p.spec,
      materialCost: pCost.estimated.materialCost,
      labourCost: pCost.estimated.labourCost,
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
    prisma.labourWorker.findMany({ orderBy: { workerCode: 'asc' } }),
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
