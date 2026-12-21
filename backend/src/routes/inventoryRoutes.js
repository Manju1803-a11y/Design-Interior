import express from 'express';
import { z } from 'zod';
import { auth, requirePermission, recordAudit } from '../middleware/auth.js';
import { prisma, PROCUREMENT_ROLES, STAFF_ROLES, EXECUTION_ROLES, makeDocNumber } from '../utils/roles.js';
import { buildProjectScopeWhere } from '../services/rbacService.js';

const router = express.Router();

// Strictly internal procurement / staff routes — customers blocked with 403
router.get('/purchase-requests', auth(), requirePermission('procurement', 'VIEW'), async (_req, res) => {
  const prs = await prisma.purchaseRequest.findMany({
    include: {
      project: { select: { id: true, name: true, projectNumber: true } },
      supplier: { select: { id: true, name: true, category: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(prs);
});

router.post('/purchase-requests', auth(), requirePermission('procurement', 'CREATE'), async (req, res) => {
  const schema = z.object({
    projectId: z.string().optional(),
    supplierId: z.string().optional(),
    neededByDate: z.string().optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
    notes: z.string().optional(),
    items: z.array(z.object({
      sku: z.string().optional(),
      name: z.string().min(1),
      qty: z.coerce.number().positive(),
      unit: z.string().default('unit'),
      estRate: z.coerce.number().nonnegative()
    })).min(1)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid purchase request payload' });

  const estimatedTotal = Math.round(parsed.data.items.reduce((s, i) => s + i.qty * i.estRate, 0) * 100) / 100;
  const pr = await prisma.purchaseRequest.create({
    data: {
      prNumber: makeDocNumber('PR'),
      projectId: parsed.data.projectId || null,
      supplierId: parsed.data.supplierId || null,
      requestedBy: req.user.name,
      items: parsed.data.items,
      estimatedTotal,
      neededByDate: parsed.data.neededByDate || '',
      priority: parsed.data.priority,
      status: 'PENDING',
      notes: parsed.data.notes
    },
    include: {
      project: { select: { id: true, name: true, projectNumber: true } },
      supplier: { select: { id: true, name: true } }
    }
  });
  await recordAudit(req.user.id, 'PR_CREATED', 'PurchaseRequest', pr.id, `${pr.prNumber} ₹${estimatedTotal}`);
  res.status(201).json(pr);
});

router.patch('/purchase-requests/:id/status', auth(PROCUREMENT_ROLES), async (req, res) => {
  const status = z.enum(['APPROVED', 'REJECTED']).safeParse(req.body.status);
  if (!status.success) return res.status(400).json({ message: 'Invalid PR status' });
  const pr = await prisma.purchaseRequest.update({
    where: { id: req.params.id },
    data: { status: status.data, approvedBy: req.user.name }
  });
  await recordAudit(req.user.id, `PR_${status.data}`, 'PurchaseRequest', pr.id, pr.prNumber);
  res.json(pr);
});

router.post('/purchase-requests/:id/convert-po', auth(PROCUREMENT_ROLES), async (req, res) => {
  const pr = await prisma.purchaseRequest.findUnique({ where: { id: req.params.id } });
  if (!pr) return res.status(404).json({ message: 'Purchase request not found' });
  if (pr.status === 'CONVERTED_TO_PO') return res.status(409).json({ message: 'PR already converted to Purchase Order' });

  const vendorId = req.body.vendorId || pr.supplierId;
  if (!vendorId) return res.status(400).json({ message: 'Please select a Supplier to issue the Purchase Order.' });

  const items = (Array.isArray(pr.items) ? pr.items : []).map((i) => ({
    sku: i.sku || '',
    name: i.name,
    qty: Number(i.qty || 1),
    unit: i.unit || 'unit',
    rate: Number(i.estRate || i.rate || 0),
    amount: Math.round(Number(i.qty || 1) * Number(i.estRate || i.rate || 0) * 100) / 100
  }));
  const totalAmount = items.reduce((s, i) => s + i.amount, 0);

  const result = await prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.create({
      data: {
        poNumber: makeDocNumber('PO'),
        projectId: pr.projectId,
        vendorId,
        prId: pr.id,
        items,
        totalAmount,
        status: 'ISSUED',
        expectedDate: pr.neededByDate || ''
      },
      include: { vendor: true, project: { select: { id: true, name: true, projectNumber: true } } }
    });
    await tx.purchaseRequest.update({
      where: { id: pr.id },
      data: { status: 'CONVERTED_TO_PO', approvedBy: pr.approvedBy || req.user.name }
    });
    return po;
  });

  await recordAudit(req.user.id, 'PR_CONVERTED_TO_PO', 'PurchaseOrder', result.id, `${pr.prNumber} -> ${result.poNumber}`);
  res.status(201).json(result);
});

// ── GOODS RECEIPT NOTES (GRN) ─────────────────────────────────────────────────
router.get('/grn', auth(), requirePermission('inventory', 'VIEW'), async (_req, res) => {
  const grns = await prisma.goodsReceiptNote.findMany({
    include: {
      purchaseOrder: {
        include: {
          vendor: { select: { id: true, name: true } },
          project: { select: { id: true, name: true, projectNumber: true } }
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(grns);
});

router.post('/grn', auth(PROCUREMENT_ROLES.concat(['SITE_SUPERVISOR'])), async (req, res) => {
  const schema = z.object({
    purchaseOrderId: z.string().min(1),
    receivedDate: z.string().default(new Date().toISOString().slice(0, 10)),
    qualityStatus: z.enum(['ACCEPTED', 'PARTIAL', 'REJECTED']).default('ACCEPTED'),
    notes: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid GRN payload' });

  const po = await prisma.purchaseOrder.findUnique({ where: { id: parsed.data.purchaseOrderId } });
  if (!po) return res.status(404).json({ message: 'Purchase Order not found' });
  if (po.status === 'RECEIVED') return res.status(409).json({ message: 'GRN already recorded and stocked for this PO.' });

  const grnNumber = makeDocNumber('GRN');
  const poItems = Array.isArray(po.items) ? po.items : [];

  const created = await prisma.$transaction(async (tx) => {
    const grn = await tx.goodsReceiptNote.create({
      data: {
        grnNumber,
        purchaseOrderId: po.id,
        receivedBy: req.user.name,
        receivedDate: parsed.data.receivedDate,
        itemsReceived: poItems,
        qualityStatus: parsed.data.qualityStatus,
        notes: parsed.data.notes
      },
      include: { purchaseOrder: { include: { vendor: true } } }
    });

    if (parsed.data.qualityStatus !== 'REJECTED') {
      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: 'RECEIVED', receivedAt: new Date() }
      });

      for (const item of poItems) {
        if (item.sku) {
          const mat = await tx.material.findUnique({
            where: { companyId_sku: { companyId: po.vendor?.companyId || req.user.companyId || 'default', sku: item.sku } }
          });
          if (mat) {
            const qty = Number(item.qty || 0);
            const updatedMat = await tx.material.update({
              where: { id: mat.id },
              data: { stockQty: { increment: qty } }
            });
            await tx.inventoryTransaction.create({
              data: {
                materialId: mat.id,
                projectId: po.projectId,
                txType: 'INWARD_GRN',
                quantity: qty,
                balanceAfter: updatedMat.stockQty,
                referenceNo: grnNumber,
                notes: `Inward via ${po.poNumber}`,
                createdBy: req.user.name
              }
            });
          }
        }
      }
    }
    return grn;
  });

  await recordAudit(req.user.id, 'GRN_RECORDED', 'GoodsReceiptNote', created.id, `${grnNumber} (${po.poNumber})`);
  res.status(201).json(created);
});

// ── INVENTORY TRANSACTIONS & SITE MATERIAL ISSUE ──────────────────────────────
router.get('/transactions', auth(), requirePermission('inventory', 'VIEW'), async (_req, res) => {
  const txs = await prisma.inventoryTransaction.findMany({
    include: { material: { select: { id: true, sku: true, name: true, unit: true, category: true } } },
    orderBy: { createdAt: 'desc' },
    take: 150
  });
  res.json(txs);
});

router.get('/issues', auth(), requirePermission('inventory', 'VIEW'), async (req, res) => {
  const issues = await prisma.materialIssue.findMany({
    where: { project: buildProjectScopeWhere(req.user, req.authScope) },
    include: {
      project: { select: { id: true, name: true, projectNumber: true } },
      material: { select: { id: true, sku: true, name: true, unit: true, stockQty: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(issues);
});

router.post('/issue', auth(EXECUTION_ROLES.concat(PROCUREMENT_ROLES)), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    materialId: z.string().min(1),
    quantity: z.coerce.number().positive(),
    issuedTo: z.string().min(2),
    issueDate: z.string().default(new Date().toISOString().slice(0, 10)),
    purpose: z.string().optional(),
    wastageQty: z.coerce.number().nonnegative().default(0)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid material issue request' });

  const mat = await prisma.material.findFirst({ where: { id: parsed.data.materialId, companyId: req.user.companyId || 'default' } });
  if (!mat) return res.status(404).json({ message: 'Material not found' });
  const project = await prisma.project.findFirst({ where: { id: parsed.data.projectId, companyId: req.user.companyId || 'default' } });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const totalDeduction = parsed.data.quantity + parsed.data.wastageQty;
  if (mat.stockQty < totalDeduction) {
    return res.status(409).json({
      message: `Insufficient stock for ${mat.name}. Available: ${mat.stockQty} ${mat.unit}, Requested: ${totalDeduction} ${mat.unit}.`
    });
  }

  const issueNumber = makeDocNumber('ISS');
  const issue = await prisma.$transaction(async (tx) => {
    const updMat = await tx.material.update({
      where: { id: mat.id },
      data: { stockQty: { decrement: totalDeduction } }
    });
    const rec = await tx.materialIssue.create({
      data: {
        issueNumber,
        projectId: parsed.data.projectId,
        materialId: mat.id,
        quantity: parsed.data.quantity,
        issuedTo: parsed.data.issuedTo,
        issueDate: parsed.data.issueDate,
        purpose: parsed.data.purpose,
        wastageQty: parsed.data.wastageQty
      },
      include: {
        project: { select: { id: true, name: true, projectNumber: true } },
        material: { select: { id: true, sku: true, name: true, unit: true, stockQty: true } }
      }
    });
    await tx.inventoryTransaction.create({
      data: {
        materialId: mat.id,
        projectId: parsed.data.projectId,
        txType: 'ISSUE_TO_SITE',
        quantity: -totalDeduction,
        balanceAfter: updMat.stockQty,
        referenceNo: issueNumber,
        notes: parsed.data.purpose || `Issued to ${parsed.data.issuedTo}`,
        createdBy: req.user.name
      }
    });
    return rec;
  });

  await recordAudit(req.user.id, 'MATERIAL_ISSUED', 'MaterialIssue', issue.id, `${issueNumber} (-${totalDeduction} ${mat.unit})`);
  res.status(201).json(issue);
});

router.post('/issues/:id/return', auth(EXECUTION_ROLES.concat(PROCUREMENT_ROLES)), async (req, res) => {
  const qty = Number(req.body.returnedQty || 0);
  if (qty <= 0) return res.status(400).json({ message: 'Returned quantity must be greater than zero' });

  const issue = await prisma.materialIssue.findUnique({ where: { id: req.params.id }, include: { material: true } });
  if (!issue) return res.status(404).json({ message: 'Material issue record not found' });
  if (issue.returnedQty + qty > issue.quantity) {
    return res.status(409).json({ message: 'Return quantity exceeds issued quantity' });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const matUpd = await tx.material.update({
      where: { id: issue.materialId },
      data: { stockQty: { increment: qty } }
    });
    const issUpd = await tx.materialIssue.update({
      where: { id: issue.id },
      data: { returnedQty: { increment: qty } },
      include: { material: true, project: { select: { id: true, name: true, projectNumber: true } } }
    });
    await tx.inventoryTransaction.create({
      data: {
        materialId: issue.materialId,
        projectId: issue.projectId,
        txType: 'RETURN',
        quantity: qty,
        balanceAfter: matUpd.stockQty,
        referenceNo: issue.issueNumber,
        notes: 'Unused site material returned to central store',
        createdBy: req.user.name
      }
    });
    return issUpd;
  });
  res.json(updated);
});

export default router;
