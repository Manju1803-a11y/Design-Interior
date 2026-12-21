import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { auth, requirePermission, recordAudit } from '../middleware/auth.js';
import { prisma, STAFF_ROLES, FINANCE_ROLES } from '../utils/roles.js';
import { buildLeadScopeWhere, buildProjectScopeWhere } from '../services/rbacService.js';

const router = express.Router();

// ── UNIFIED FINANCE SUMMARY (CUSTOMERS, VENDORS, SUPPLIERS, LABOUR, EXPENSES) ─
router.get('/finance/summary', auth(), requirePermission('finance', 'VIEW'), async (req, res) => {
  const projScope = buildProjectScopeWhere(req.user, req.authScope);
  const projects = await prisma.project.findMany({ where: projScope, select: { id: true, name: true, projectNumber: true, budget: true, status: true, progressPct: true } });
  const scopedIds = projects.map((p) => p.id);
  const isScoped = Object.keys(projScope || {}).length > 0;
  const projectFilter = isScoped ? { projectId: { in: scopedIds } } : {};
  const [invoices, vendorPayments, labourPayments, expenses, purchaseOrders] = await Promise.all([
    prisma.invoice.findMany({ where: projectFilter, include: { project: { select: { id: true, name: true, projectNumber: true, customer: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' } }),
    prisma.vendorPayment.findMany({ where: projectFilter, include: { vendor: { select: { id: true, name: true, partnerType: true } }, project: { select: { id: true, name: true, projectNumber: true } } }, orderBy: { createdAt: 'desc' } }),
    prisma.labourPayment.findMany({ where: projectFilter, include: { worker: { select: { id: true, workerCode: true, name: true, skillType: true } } }, orderBy: { createdAt: 'desc' } }),
    prisma.expense.findMany({ where: projectFilter, include: { project: { select: { id: true, name: true, projectNumber: true } } }, orderBy: { createdAt: 'desc' } }),
    prisma.purchaseOrder.findMany({ where: projectFilter, select: { id: true, projectId: true, totalAmount: true, status: true } })
  ]);

  const customerReceived = invoices.filter((i) => i.status === 'PAID').reduce((s, i) => s + i.totalAmount, 0);
  const customerReceivable = invoices.filter((i) => i.status !== 'PAID').reduce((s, i) => s + i.totalAmount, 0);
  const supplierPayments = vendorPayments.filter((vp) => vp.vendor?.partnerType === 'SUPPLIER');
  const contractorPayments = vendorPayments.filter((vp) => vp.vendor?.partnerType === 'VENDOR');
  const supplierPaid = supplierPayments.reduce((s, p) => s + p.amount, 0);
  const vendorPaid = contractorPayments.reduce((s, p) => s + p.amount, 0);
  const labourPaid = labourPayments.reduce((s, p) => s + p.netPaid, 0);
  const expenseTotal = expenses.reduce((s, e) => s + e.amount, 0);
  const totalOutflow = supplierPaid + vendorPaid + labourPaid + expenseTotal;

  const projectProfitability = projects.map((proj) => {
    const rev = invoices.filter((i) => i.projectId === proj.id && i.status === 'PAID').reduce((s, i) => s + i.totalAmount, 0);
    const invoiced = invoices.filter((i) => i.projectId === proj.id).reduce((s, i) => s + i.totalAmount, 0);
    const poCost = purchaseOrders.filter((po) => po.projectId === proj.id && po.status !== 'CANCELLED').reduce((s, po) => s + po.totalAmount, 0);
    const vCost = vendorPayments.filter((vp) => vp.projectId === proj.id).reduce((s, vp) => s + vp.amount, 0);
    const lCost = labourPayments.filter((lp) => lp.projectId === proj.id).reduce((s, lp) => s + lp.netPaid, 0);
    const eCost = expenses.filter((e) => e.projectId === proj.id).reduce((s, e) => s + e.amount, 0);
    const actualCost = poCost + vCost + lCost + eCost;
    const estRevenue = Math.max(proj.budget || 0, invoiced);
    const grossMargin = estRevenue - actualCost;
    const marginPct = estRevenue > 0 ? Math.round((grossMargin / estRevenue) * 100) : 0;
    return {
      projectId: proj.id,
      projectNumber: proj.projectNumber,
      name: proj.name,
      status: proj.status,
      budget: proj.budget,
      collected: rev,
      actualCost,
      grossMargin,
      marginPct
    };
  });

  res.json({
    totals: {
      customerReceived,
      customerReceivable,
      supplierPaid,
      vendorPaid,
      labourPaid,
      expenseTotal,
      totalOutflow,
      netCashflow: customerReceived - totalOutflow
    },
    invoices,
    supplierPayments,
    contractorPayments,
    labourPayments,
    expenses,
    projectProfitability
  });
});

// ── MANAGEMENT REPORTS (ALL 9 REPORTS COMPUTED FROM DB) ────────────────────────
router.get('/reports/overview', auth(), requirePermission('reports', 'VIEW'), async (req, res) => {
  const scopedProjects = await prisma.project.findMany({
    where: buildProjectScopeWhere(req.user, req.authScope),
    select: { id: true }
  });
  const scopedProjectIds = scopedProjects.map((project) => project.id);
  const projectFilter = { projectId: { in: scopedProjectIds } };
  const [
    leads,
    siteVisits,
    proposals,
    projects,
    materials,
    materialIssues,
    vendors,
    labourPayments,
    labourAttendance,
    dailyReports,
    qualityChecks,
    invoices,
    expenses,
    vendorPayments
  ] = await Promise.all([
    prisma.lead.findMany({ where: buildLeadScopeWhere(req.user, req.authScope) }),
    prisma.siteVisit.findMany({ where: { OR: [{ projectId: { in: scopedProjectIds } }, { lead: buildLeadScopeWhere(req.user, req.authScope) }] } }),
    prisma.proposal.findMany({ where: projectFilter }),
    prisma.project.findMany({ where: { id: { in: scopedProjectIds } } }),
    prisma.material.findMany({ where: { companyId: req.user.companyId || 'default' } }),
    prisma.materialIssue.findMany({ where: projectFilter, include: { material: true, project: { select: { name: true, projectNumber: true } } } }),
    prisma.vendor.findMany({
      where: {
        companyId: req.user.companyId || 'default',
        OR: [
          { purchaseOrders: { some: projectFilter } },
          { workOrders: { some: projectFilter } },
          { labourWorkers: { some: { assignments: { some: projectFilter } } } }
        ]
      },
      include: { _count: { select: { purchaseOrders: true, workOrders: true } } }
    }),
    prisma.labourPayment.findMany({ where: projectFilter }),
    prisma.labourAttendance.findMany({ where: projectFilter }),
    prisma.siteDailyReport.findMany({ where: projectFilter, include: { project: { select: { name: true, projectNumber: true } } }, orderBy: { reportDate: 'desc' } }),
    prisma.qualityInspection.findMany({ where: projectFilter, include: { project: { select: { name: true, projectNumber: true } } } }),
    prisma.invoice.findMany({ where: projectFilter }),
    prisma.expense.findMany({ where: projectFilter }),
    prisma.vendorPayment.findMany({ where: projectFilter })
  ]);

  const wonLeads = leads.filter((l) => ['WON', 'CONVERTED'].includes(l.stage)).length;
  const acceptedQuotations = proposals.filter((p) => ['ACCEPTED', 'APPROVED'].includes(p.status));

  const projectProfitability = projects.map((p) => {
    const collected = invoices.filter((i) => i.projectId === p.id && i.status === 'PAID').reduce((s, i) => s + i.totalAmount, 0);
    const costs =
      vendorPayments.filter((vp) => vp.projectId === p.id).reduce((s, vp) => s + vp.amount, 0) +
      labourPayments.filter((lp) => lp.projectId === p.id).reduce((s, lp) => s + lp.netPaid, 0) +
      expenses.filter((e) => e.projectId === p.id).reduce((s, e) => s + e.amount, 0);
    return {
      projectNumber: p.projectNumber,
      name: p.name,
      budget: p.budget,
      collected,
      costs,
      margin: Math.max(p.budget || 0, collected) - costs
    };
  });

  res.json({
    leadConversionReport: {
      totalLeads: leads.length,
      wonLeads,
      lostLeads: leads.filter((l) => l.stage === 'LOST').length,
      conversionPct: leads.length ? Math.round((wonLeads / leads.length) * 100) : 0,
      siteVisitsCompleted: siteVisits.filter((v) => v.status === 'COMPLETED').length
    },
    salesPipelineReport: {
      totalPipelineValue: leads.filter((l) => l.stage !== 'LOST').reduce((s, l) => s + (l.budget || 0), 0),
      activeProjectValue: projects.reduce((s, p) => s + (p.budget || 0), 0)
    },
    quotationConversionReport: {
      totalQuotations: proposals.length,
      acceptedCount: acceptedQuotations.length,
      acceptedValue: acceptedQuotations.reduce((s, q) => s + q.amount, 0),
      conversionPct: proposals.length ? Math.round((acceptedQuotations.length / proposals.length) * 100) : 0
    },
    projectProfitabilityReport: projectProfitability,
    materialConsumptionReport: materialIssues.map((mi) => ({
      issueNumber: mi.issueNumber,
      project: mi.project?.name,
      material: mi.material?.name,
      sku: mi.material?.sku,
      issuedQty: mi.quantity,
      returnedQty: mi.returnedQty,
      wastageQty: mi.wastageQty,
      netConsumed: mi.quantity - mi.returnedQty,
      unit: mi.material?.unit
    })),
    partnerPerformanceReport: vendors.map((v) => ({
      id: v.id,
      name: v.name,
      partnerType: v.partnerType,
      category: v.category,
      rating: v.rating,
      ordersCount: v.partnerType === 'SUPPLIER' ? v._count.purchaseOrders : v._count.workOrders
    })),
    labourCostReport: {
      totalWagesPaid: labourPayments.reduce((s, p) => s + p.netPaid, 0),
      totalAttendanceLogs: labourAttendance.length,
      totalOvertimeHours: labourAttendance.reduce((s, a) => s + (a.overtimeHours || 0), 0)
    },
    inventoryReport: {
      totalSkus: materials.length,
      totalInventoryValue: Math.round(materials.reduce((s, m) => s + m.stockQty * m.costPrice, 0)),
      lowStockItems: materials.filter((m) => m.stockQty <= m.minStock).map((m) => ({ sku: m.sku, name: m.name, stockQty: m.stockQty, minStock: m.minStock }))
    },
    delayAndQualityReport: {
      averageQualityScore: qualityChecks.length ? Math.round(qualityChecks.reduce((s, q) => s + q.score, 0) / qualityChecks.length) : 100,
      openSnags: qualityChecks.filter((q) => q.status !== 'PASSED').length,
      recentIssues: dailyReports.filter((r) => r.issuesAndDelays && r.issuesAndDelays !== 'None').slice(0, 8)
    }
  });
});

// ── EMPLOYEES DIRECTORY ────────────────────────────────────────────────────────
router.get('/employees', auth(), requirePermission('user_management', 'VIEW'), async (req, res) => {
  const companyFilter = req.authScope === 'GLOBAL' ? {} : { companyId: req.user.companyId || 'default' };
  const employees = await prisma.user.findMany({
    where: { ...companyFilter, role: { notIn: ['CUSTOMER', 'CLIENT'] } },
    select: {
      id: true, name: true, email: true, phone: true, role: true, status: true,
      city: true, department: true, designation: true, employeeCode: true, joinDate: true, createdAt: true
    },
    orderBy: { createdAt: 'asc' }
  });
  res.json(employees);
});

router.post('/employees', auth(['SUPER_ADMIN', 'ADMIN']), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().optional(),
    role: z.enum(STAFF_ROLES.concat(['CONTRACTOR', 'VENDOR'])),
    department: z.string().optional(),
    designation: z.string().optional(),
    employeeCode: z.string().optional(),
    joinDate: z.string().optional(),
    city: z.string().default('Bengaluru'),
    password: z.string().min(8)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid employee details' });

  const exists = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (exists) return res.status(409).json({ message: 'An account with this email already exists.' });

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const { password, ...rest } = parsed.data;
  const employee = await prisma.user.create({
    data: { ...rest, email: rest.email.toLowerCase(), passwordHash, company: 'Aura Interiors Studio' },
    select: { id: true, name: true, email: true, role: true, department: true, designation: true, employeeCode: true, joinDate: true, status: true }
  });
  await recordAudit(req.user.id, 'EMPLOYEE_ADDED', 'User', employee.id, `${employee.name} (${employee.role})`);
  res.status(201).json(employee);
});

export default router;
