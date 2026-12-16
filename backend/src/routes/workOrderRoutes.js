import express from 'express';
import { z } from 'zod';
import { auth, recordAudit, accessibleProject } from '../middleware/auth.js';
import { prisma, QUOTATION_ROLES, WORK_ORDER_ROLES, isCustomerRole, makeDocNumber } from '../utils/roles.js';

const router = express.Router();

// ── QUOTATIONS (PROPOSALS + GST + LINE ITEMS) ─────────────────────────────────
router.get('/quotations', auth(), async (req, res) => {
  const isCustomer = isCustomerRole(req.user.role);
  const quotations = await prisma.proposal.findMany({
    where: isCustomer ? { project: { customerId: req.user.id } } : {},
    include: {
      project: {
        select: {
          id: true,
          name: true,
          projectNumber: true,
          location: true,
          customer: { select: { id: true, name: true, email: true, phone: true } }
        }
      },
      workOrders: { select: { id: true, workOrderNumber: true, status: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(quotations);
});

router.post('/quotations', auth(QUOTATION_ROLES), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    title: z.string().min(3),
    description: z.string().optional(),
    scopeSummary: z.string().optional(),
    timelineWeeks: z.coerce.number().int().positive().default(8),
    paymentTerms: z.string().optional(),
    warranty: z.string().optional(),
    exclusions: z.string().optional(),
    validUntil: z.string().optional(),
    discountPct: z.coerce.number().min(0).max(50).default(0),
    cgstPct: z.coerce.number().min(0).max(28).default(9),
    sgstPct: z.coerce.number().min(0).max(28).default(9),
    igstPct: z.coerce.number().min(0).max(28).default(0),
    lineItems: z.array(z.object({
      itemName: z.string().min(1),
      room: z.string().default('General'),
      unit: z.string().default('sqft'),
      qty: z.coerce.number().positive(),
      rate: z.coerce.number().nonnegative()
    })).default([]),
    status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'SENT']).default('DRAFT')
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid quotation data' });

  const project = await prisma.project.findUnique({ where: { id: parsed.data.projectId } });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const latest = await prisma.proposal.findFirst({ where: { projectId: project.id }, orderBy: { version: 'desc' } });
  const version = (latest?.version || 0) + 1;

  const computedItems = parsed.data.lineItems.map((it) => ({
    ...it,
    amount: Math.round(it.qty * it.rate * 100) / 100
  }));

  const rawSubtotal = computedItems.length
    ? computedItems.reduce((s, it) => s + it.amount, 0)
    : Number(req.body.subtotal || project.budget || 500000);

  const discountAmount = Math.round(rawSubtotal * (parsed.data.discountPct / 100) * 100) / 100;
  const taxableBase = Math.max(0, rawSubtotal - discountAmount);
  const gstPctTotal = parsed.data.igstPct > 0 ? parsed.data.igstPct : parsed.data.cgstPct + parsed.data.sgstPct;
  const gstAmount = Math.round(taxableBase * (gstPctTotal / 100) * 100) / 100;
  const amount = Math.round((taxableBase + gstAmount) * 100) / 100;

  const qtnNumber = makeDocNumber('QTN');
  const quotation = await prisma.proposal.create({
    data: {
      proposalNumber: `PROP-${project.projectNumber}-V${version}-${Math.floor(10 + Math.random() * 89)}`,
      quotationNumber: qtnNumber,
      projectId: project.id,
      title: parsed.data.title,
      description: parsed.data.description,
      scopeSummary: parsed.data.scopeSummary || `${project.areaSqft} sq.ft turnkey scope`,
      timelineWeeks: parsed.data.timelineWeeks,
      paymentTerms: parsed.data.paymentTerms,
      warranty: parsed.data.warranty,
      exclusions: parsed.data.exclusions,
      validUntil: parsed.data.validUntil || new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
      subtotal: rawSubtotal,
      discountPct: parsed.data.discountPct,
      discountAmount,
      cgstPct: parsed.data.igstPct > 0 ? 0 : parsed.data.cgstPct,
      sgstPct: parsed.data.igstPct > 0 ? 0 : parsed.data.sgstPct,
      igstPct: parsed.data.igstPct,
      gstAmount,
      amount,
      lineItems: computedItems,
      status: parsed.data.status,
      version
    },
    include: { project: { select: { id: true, name: true, projectNumber: true } } }
  });

  if (parsed.data.status === 'SENT') {
    await prisma.project.update({ where: { id: project.id }, data: { status: 'PROPOSAL_SENT' } });
    await prisma.notification.create({
      data: {
        userId: project.customerId,
        title: `Quotation ${qtnNumber} Sent`,
        message: `${quotation.title} (₹${amount.toLocaleString('en-IN')}) is ready for your approval.`,
        type: 'PROPOSAL'
      }
    });
  }

  await recordAudit(req.user.id, 'QUOTATION_CREATED', 'Proposal', quotation.id, `${qtnNumber} v${version} ₹${amount}`);
  res.status(201).json(quotation);
});

router.patch('/quotations/:id/status', auth(), async (req, res) => {
  const quotation = await prisma.proposal.findUnique({ where: { id: req.params.id }, include: { project: true } });
  if (!quotation || (isCustomerRole(req.user.role) && quotation.project.customerId !== req.user.id)) {
    return res.status(404).json({ message: 'Quotation not found' });
  }
  if (['APPROVED', 'ACCEPTED'].includes(quotation.status)) {
    return res.status(409).json({ message: 'Accepted quotations are immutable. Create a new revision for any scope change.' });
  }

  const parsed = z.enum([
    'DRAFT',
    'PENDING_APPROVAL',
    'APPROVED',
    'SENT',
    'VIEWED',
    'REVISION_REQUESTED',
    'IN_REVISION',
    'ACCEPTED',
    'REJECTED',
    'EXPIRED'
  ]).safeParse(req.body.status);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid quotation status' });

  const nextStatus = parsed.data;
  const isFinalApproval = nextStatus === 'ACCEPTED' || nextStatus === 'APPROVED';

  const updated = await prisma.$transaction(async (tx) => {
    const qUpd = await tx.proposal.update({
      where: { id: quotation.id },
      data: {
        status: nextStatus,
        customerComment: req.body.customerComment ?? quotation.customerComment,
        ...(nextStatus === 'VIEWED' ? { viewedAt: new Date() } : {}),
        ...(nextStatus === 'PENDING_APPROVAL' || nextStatus === 'SENT' ? { internalApprovedBy: req.user.name, internalApprovedAt: new Date() } : {}),
        ...(isFinalApproval ? { approvedAt: new Date() } : {})
      }
    });

    if (isFinalApproval) {
      await tx.project.update({
        where: { id: quotation.projectId },
        data: { status: 'EXECUTION', budget: quotation.amount, progressPct: Math.max(45, quotation.project.progressPct) }
      });

      const existingInvCount = await tx.invoice.count({ where: { projectId: quotation.projectId } });
      if (existingInvCount === 0) {
        const stages = [
          { label: 'Booking & Design Signoff (10%)', pct: 0.1, status: 'DUE', days: 3 },
          { label: 'Factory Production & Material Dispatch (40%)', pct: 0.4, status: 'UPCOMING', days: 14 },
          { label: 'Site Installation & Finishing (30%)', pct: 0.3, status: 'UPCOMING', days: 30 },
          { label: 'Final Handover & Warranty Issuance (20%)', pct: 0.2, status: 'UPCOMING', days: 45 }
        ];
        for (let i = 0; i < stages.length; i++) {
          const totalAmount = Math.round(quotation.amount * stages[i].pct);
          const baseAmount = Math.round(totalAmount / 1.18);
          const gstAmount = totalAmount - baseAmount;
          const due = new Date(Date.now() + stages[i].days * 86400000).toISOString().slice(0, 10);
          await tx.invoice.create({
            data: {
              invoiceNumber: `INV-${quotation.project.projectNumber}-${i + 1}`,
              projectId: quotation.projectId,
              milestone: stages[i].label,
              invoiceType: i === 0 ? 'TAX_INVOICE' : 'PROFORMA',
              baseAmount,
              gstAmount,
              totalAmount,
              status: stages[i].status,
              dueDate: due
            }
          });
        }
      }
    }
    return qUpd;
  });

  await recordAudit(req.user.id, `QUOTATION_${nextStatus}`, 'Proposal', quotation.id, req.body.customerComment || quotation.quotationNumber || '');
  res.json(updated);
});

// ── WORK ORDERS ───────────────────────────────────────────────────────────────
router.get('/work-orders', auth(), async (req, res) => {
  const isCustomer = isCustomerRole(req.user.role);
  const workOrders = await prisma.workOrder.findMany({
    where: isCustomer ? { customerVisible: true, project: { customerId: req.user.id } } : {},
    include: {
      project: { select: { id: true, name: true, projectNumber: true, location: true, customer: { select: { id: true, name: true } } } },
      proposal: { select: { id: true, proposalNumber: true, quotationNumber: true, amount: true } },
      ...(isCustomer ? {} : { vendor: { select: { id: true, name: true, category: true, phone: true } } }),
      lineItems: true,
      milestones: { orderBy: { dueDate: 'asc' } }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(workOrders);
});

router.post('/work-orders/from-proposal/:proposalId', auth(WORK_ORDER_ROLES), async (req, res) => {
  const proposal = await prisma.proposal.findUnique({
    where: { id: req.params.proposalId },
    include: { project: true }
  });
  if (!proposal) return res.status(404).json({ message: 'Quotation/Proposal not found' });
  if (!['ACCEPTED', 'APPROVED'].includes(proposal.status)) {
    return res.status(409).json({ message: 'Only Accepted or Approved quotations can be converted into a Work Order.' });
  }

  const woNumber = makeDocNumber('WO');
  const subtotal = proposal.subtotal || Math.round(proposal.amount / 1.18);
  const taxAmount = proposal.gstAmount || Math.round(proposal.amount - subtotal);
  const items = Array.isArray(proposal.lineItems) && proposal.lineItems.length
    ? proposal.lineItems.map((it) => ({
        itemName: it.itemName || 'Turnkey Interior Package',
        category: it.category || 'Interior Work',
        roomName: it.room || 'General',
        unit: it.unit || 'sqft',
        quantity: Number(it.qty || 1),
        unitRate: Number(it.rate || 0),
        amount: Number(it.amount || 0),
        status: 'PENDING'
      }))
    : [
        {
          itemName: proposal.title,
          category: 'Turnkey Interior Package',
          roomName: 'All Rooms',
          unit: 'job',
          quantity: 1,
          unitRate: subtotal,
          amount: subtotal,
          status: 'PENDING'
        }
      ];

  const startDate = req.body.startDate || new Date().toISOString().slice(0, 10);
  const targetEndDate = req.body.targetEndDate || new Date(Date.now() + (proposal.timelineWeeks || 8) * 7 * 86400000).toISOString().slice(0, 10);

  const workOrder = await prisma.workOrder.create({
    data: {
      workOrderNumber: woNumber,
      projectId: proposal.projectId,
      proposalId: proposal.id,
      vendorId: req.body.vendorId || null,
      title: req.body.title || `Work Order — ${proposal.project.name}`,
      scopeOfWork: proposal.scopeSummary || proposal.description || proposal.title,
      startDate,
      targetEndDate,
      subtotal,
      taxAmount,
      totalAmount: proposal.amount,
      status: 'ISSUED',
      terms: req.body.terms || proposal.paymentTerms,
      assignedSupervisor: req.body.assignedSupervisor || req.user.name,
      approvedBy: req.user.name,
      customerVisible: req.body.customerVisible !== false,
      lineItems: { create: items },
      milestones: {
        create: [
          { title: 'Site Marking, Civil & MEP Rough-In', percentage: 30, amount: Math.round(proposal.amount * 0.3), dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), status: 'PENDING' },
          { title: 'Carcass Manufacturing & Site Installation', percentage: 45, amount: Math.round(proposal.amount * 0.45), dueDate: new Date(Date.now() + 35 * 86400000).toISOString().slice(0, 10), status: 'PENDING' },
          { title: 'Hardware Finishing, QC & Handover', percentage: 25, amount: Math.round(proposal.amount * 0.25), dueDate: targetEndDate, status: 'PENDING' }
        ]
      }
    },
    include: { lineItems: true, milestones: true, vendor: true, project: { select: { id: true, name: true, projectNumber: true } } }
  });

  await prisma.project.update({ where: { id: proposal.projectId }, data: { status: 'EXECUTION' } });
  await recordAudit(req.user.id, 'WORK_ORDER_CREATED', 'WorkOrder', workOrder.id, `${woNumber} from ${proposal.quotationNumber || proposal.proposalNumber}`);
  res.status(201).json(workOrder);
});

router.post('/work-orders', auth(WORK_ORDER_ROLES), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    vendorId: z.string().optional(),
    title: z.string().min(3),
    scopeOfWork: z.string().optional(),
    startDate: z.string().optional(),
    targetEndDate: z.string().optional(),
    assignedSupervisor: z.string().optional(),
    terms: z.string().optional(),
    customerVisible: z.boolean().default(true),
    lineItems: z.array(z.object({
      itemName: z.string().min(1),
      category: z.string().default('Modular'),
      roomName: z.string().default('General'),
      unit: z.string().default('sqft'),
      quantity: z.coerce.number().positive(),
      unitRate: z.coerce.number().nonnegative()
    })).default([])
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid work order payload' });

  const items = parsed.data.lineItems.map((it) => ({ ...it, amount: Math.round(it.quantity * it.unitRate * 100) / 100, status: 'PENDING' }));
  const subtotal = items.reduce((s, it) => s + it.amount, 0) || Number(req.body.subtotal || 0);
  const taxAmount = Math.round(subtotal * 0.18 * 100) / 100;
  const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

  const wo = await prisma.workOrder.create({
    data: {
      workOrderNumber: makeDocNumber('WO'),
      projectId: parsed.data.projectId,
      vendorId: parsed.data.vendorId || null,
      title: parsed.data.title,
      scopeOfWork: parsed.data.scopeOfWork,
      startDate: parsed.data.startDate,
      targetEndDate: parsed.data.targetEndDate,
      subtotal,
      taxAmount,
      totalAmount,
      status: 'ISSUED',
      assignedSupervisor: parsed.data.assignedSupervisor || req.user.name,
      terms: parsed.data.terms,
      customerVisible: parsed.data.customerVisible,
      approvedBy: req.user.name,
      ...(items.length ? { lineItems: { create: items } } : {})
    },
    include: { lineItems: true, milestones: true, vendor: true, project: { select: { id: true, name: true, projectNumber: true } } }
  });

  await recordAudit(req.user.id, 'WORK_ORDER_CREATED', 'WorkOrder', wo.id, wo.workOrderNumber);
  res.status(201).json(wo);
});

router.patch('/work-orders/:id', auth(WORK_ORDER_ROLES), async (req, res) => {
  const schema = z.object({
    status: z.enum(['DRAFT', 'ISSUED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CLOSED']).optional(),
    vendorId: z.string().nullable().optional(),
    assignedSupervisor: z.string().optional(),
    startDate: z.string().optional(),
    targetEndDate: z.string().optional(),
    terms: z.string().optional(),
    customerVisible: z.boolean().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid work order update' });

  const updated = await prisma.workOrder.update({
    where: { id: req.params.id },
    data: parsed.data,
    include: { lineItems: true, milestones: true, vendor: true, project: { select: { id: true, name: true, projectNumber: true } } }
  });
  await recordAudit(req.user.id, 'WORK_ORDER_UPDATED', 'WorkOrder', updated.id, `${updated.workOrderNumber} -> ${updated.status}`);
  res.json(updated);
});

router.patch('/work-orders/milestones/:milestoneId', auth(WORK_ORDER_ROLES), async (req, res) => {
  const parsed = z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED']).safeParse(req.body.status);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid milestone status' });
  const m = await prisma.workOrderMilestone.update({
    where: { id: req.params.milestoneId },
    data: { status: parsed.data, completedAt: parsed.data === 'COMPLETED' ? new Date() : null }
  });
  res.json(m);
});

router.patch('/work-orders/items/:itemId', auth(WORK_ORDER_ROLES), async (req, res) => {
  const parsed = z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED']).safeParse(req.body.status);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid line item status' });
  const item = await prisma.workOrderLineItem.update({
    where: { id: req.params.itemId },
    data: { status: parsed.data }
  });
  res.json(item);
});

export default router;
