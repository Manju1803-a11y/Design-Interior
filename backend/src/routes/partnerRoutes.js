import express from 'express';
import { z } from 'zod';
import { auth, requirePermission, recordAudit } from '../middleware/auth.js';
import { prisma, STAFF_ROLES, PROCUREMENT_ROLES, FINANCE_ROLES, makeDocNumber } from '../utils/roles.js';

const router = express.Router();

// Dedicated Vendors (Service/Execution Contractors) & Suppliers (Material Wholesalers)
router.get('/vendors', auth(), requirePermission('vendors', 'VIEW'), async (req, res) => {
  const vendors = await prisma.vendor.findMany({
    where: { companyId: req.user.companyId || 'default', partnerType: 'VENDOR' },
    include: {
      workOrders: { select: { id: true, workOrderNumber: true, totalAmount: true, status: true } },
      vendorPayments: { orderBy: { paymentDate: 'desc' } },
      _count: { select: { workOrders: true, labourWorkers: true, vendorPayments: true } }
    },
    orderBy: { name: 'asc' }
  });
  res.json(vendors);
});

router.get('/suppliers', auth(), requirePermission('vendors', 'VIEW'), async (req, res) => {
  const suppliers = await prisma.vendor.findMany({
    where: { companyId: req.user.companyId || 'default', partnerType: 'SUPPLIER' },
    include: {
      materials: { select: { id: true, sku: true, name: true, category: true, unit: true, costPrice: true, unitPrice: true, stockQty: true } },
      purchaseOrders: { select: { id: true, poNumber: true, totalAmount: true, status: true, expectedDate: true } },
      vendorPayments: { orderBy: { paymentDate: 'desc' } },
      _count: { select: { materials: true, purchaseOrders: true, purchaseRequests: true, vendorPayments: true } }
    },
    orderBy: { name: 'asc' }
  });
  res.json(suppliers);
});

router.post('/', auth(['SUPER_ADMIN', 'ADMIN', 'PROCUREMENT_MANAGER', 'PROCUREMENT', 'PROJECT_MANAGER']), async (req, res) => {
  const schema = z.object({
    partnerType: z.enum(['VENDOR', 'SUPPLIER']).default('VENDOR'),
    name: z.string().min(2),
    category: z.string().min(2),
    specialization: z.string().optional(),
    contactPerson: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    city: z.string().default('Bengaluru'),
    serviceLocations: z.string().optional(),
    gstin: z.string().optional(),
    paymentTerms: z.string().default('30 Days Net'),
    leadTimeDays: z.coerce.number().int().nonnegative().default(5),
    bankDetails: z.string().optional(),
    contractsSummary: z.string().optional(),
    rateCard: z.any().optional(),
    rating: z.coerce.number().min(1).max(5).default(4.5)
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid partner details' });

  const partner = await prisma.vendor.create({ data: { ...parsed.data, companyId: req.user.companyId || 'default' } });
  await recordAudit(req.user.id, `${parsed.data.partnerType}_CREATED`, 'Vendor', partner.id, partner.name);
  res.status(201).json(partner);
});

router.patch('/:id', auth(['SUPER_ADMIN', 'ADMIN', 'PROCUREMENT_MANAGER', 'PROCUREMENT', 'PROJECT_MANAGER']), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).optional(),
    category: z.string().optional(),
    specialization: z.string().optional(),
    contactPerson: z.string().optional(),
    phone: z.string().optional(),
    city: z.string().optional(),
    serviceLocations: z.string().optional(),
    paymentTerms: z.string().optional(),
    leadTimeDays: z.coerce.number().int().nonnegative().optional(),
    contractsSummary: z.string().optional(),
    rateCard: z.any().optional(),
    rating: z.coerce.number().min(1).max(5).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid partner update' });

  const existing = await prisma.vendor.findFirst({ where: { id: req.params.id, companyId: req.user.companyId || 'default' } });
  if (!existing) return res.status(404).json({ message: 'Partner not found' });
  const updated = await prisma.vendor.update({ where: { id: req.params.id }, data: parsed.data });
  await recordAudit(req.user.id, 'PARTNER_UPDATED', 'Vendor', updated.id, updated.name);
  res.json(updated);
});

// ── VENDOR & SUPPLIER PAYMENTS ─────────────────────────────────────────────────
router.get('/payments', auth(STAFF_ROLES), async (req, res) => {
  const { partnerType } = req.query;
  const payments = await prisma.vendorPayment.findMany({
    where: partnerType ? { vendor: { partnerType: String(partnerType) } } : {},
    include: {
      vendor: { select: { id: true, name: true, partnerType: true, category: true } },
      project: { select: { id: true, name: true, projectNumber: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(payments);
});

router.post('/payments', auth(FINANCE_ROLES.concat(PROCUREMENT_ROLES)), async (req, res) => {
  const schema = z.object({
    vendorId: z.string().min(1),
    projectId: z.string().optional(),
    referenceType: z.enum(['WORK_ORDER', 'PURCHASE_ORDER', 'ADVANCE']).default('WORK_ORDER'),
    referenceId: z.string().optional(),
    amount: z.coerce.number().positive(),
    paymentMode: z.string().default('NEFT'),
    transactionRef: z.string().optional(),
    paymentDate: z.string().default(new Date().toISOString().slice(0, 10)),
    notes: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid partner payment details' });

  const payment = await prisma.vendorPayment.create({
    data: {
      ...parsed.data,
      paymentNumber: makeDocNumber('VP'),
      status: 'PAID'
    },
    include: {
      vendor: { select: { id: true, name: true, partnerType: true } },
      project: { select: { id: true, name: true, projectNumber: true } }
    }
  });

  await recordAudit(req.user.id, 'PARTNER_PAYMENT', 'VendorPayment', payment.id, `${payment.paymentNumber} ₹${payment.amount} to ${payment.vendor.name}`);
  res.status(201).json(payment);
});

export default router;
