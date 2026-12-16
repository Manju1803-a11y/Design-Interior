import express from 'express';
import { z } from 'zod';
import { auth, requirePermission, recordAudit, accessibleProject } from '../middleware/auth.js';
import { prisma, EXECUTION_ROLES, STAFF_ROLES, isCustomerRole, makeDocNumber } from '../utils/roles.js';
import { checkUserPermission, buildProjectScopeWhere } from '../services/rbacService.js';

const router = express.Router();

// ── DESIGN APPROVALS QUEUE ────────────────────────────────────────────────────
router.get('/design-approvals', auth(), async (req, res) => {
  const isCustomer = isCustomerRole(req.user.role);
  const perm = !isCustomer ? await checkUserPermission(req.user, 'design_approvals', 'VIEW') : { allowed: true, scope: 'OWN' };
  if (!perm.allowed) return res.status(403).json({ message: 'Access denied: missing permission design_approvals.view' });
  const projWhere = isCustomer ? { customerId: req.user.id } : buildProjectScopeWhere(req.user, perm.scope);
  const designs = await prisma.designVersion.findMany({
    where: { project: projWhere },
    include: {
      project: { select: { id: true, name: true, projectNumber: true, status: true, customer: { select: { id: true, name: true } } } }
    },
    orderBy: { updatedAt: 'desc' }
  });
  res.json(designs);
});

// ── DAILY SITE PROGRESS REPORTS (DPR) ─────────────────────────────────────────
router.get('/daily-reports', auth(), async (req, res) => {
  const isCustomer = isCustomerRole(req.user.role);
  const perm = !isCustomer ? await checkUserPermission(req.user, 'tasks', 'VIEW') : { allowed: true, scope: 'OWN' };
  if (!perm.allowed) return res.status(403).json({ message: 'Access denied: missing permission tasks.view' });
  const projWhere = isCustomer ? { customerId: req.user.id } : buildProjectScopeWhere(req.user, perm.scope);
  const { projectId } = req.query;
  const reports = await prisma.siteDailyReport.findMany({
    where: {
      ...(projectId ? { projectId: String(projectId) } : {}),
      project: projWhere
    },
    include: {
      project: { select: { id: true, name: true, projectNumber: true, location: true } }
    },
    orderBy: [{ reportDate: 'desc' }, { createdAt: 'desc' }]
  });
  res.json(reports);
});

router.post('/daily-reports', auth(EXECUTION_ROLES), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    reportDate: z.string().default(new Date().toISOString().slice(0, 10)),
    summary: z.string().min(3),
    workCompleted: z.string().min(3),
    workforceCount: z.coerce.number().int().nonnegative().default(0),
    weatherOrAccess: z.string().optional(),
    issuesAndDelays: z.string().optional(),
    nextDayPlan: z.string().optional(),
    progressPct: z.coerce.number().int().min(0).max(100).optional(),
    photosJson: z.any().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid daily progress report details' });

  const project = await prisma.project.findUnique({ where: { id: parsed.data.projectId } });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const progress = parsed.data.progressPct ?? project.progressPct;
  const report = await prisma.$transaction(async (tx) => {
    const dpr = await tx.siteDailyReport.create({
      data: {
        ...parsed.data,
        reportNumber: makeDocNumber('DPR'),
        supervisorName: req.user.name,
        progressPct: progress
      },
      include: { project: { select: { id: true, name: true, projectNumber: true } } }
    });
    if (parsed.data.progressPct !== undefined) {
      await tx.project.update({ where: { id: project.id }, data: { progressPct: progress } });
    }
    return dpr;
  });

  await recordAudit(req.user.id, 'DPR_SUBMITTED', 'SiteDailyReport', report.id, `${report.reportNumber} (${progress}%)`);
  res.status(201).json(report);
});

// ── QUALITY & SAFETY INSPECTIONS ──────────────────────────────────────────────
router.get('/quality-checks', auth(), async (req, res) => {
  const isCustomer = isCustomerRole(req.user.role);
  const perm = !isCustomer ? await checkUserPermission(req.user, 'tasks', 'VIEW') : { allowed: true, scope: 'OWN' };
  if (!perm.allowed) return res.status(403).json({ message: 'Access denied: missing permission tasks.view' });
  const projWhere = isCustomer ? { customerId: req.user.id } : buildProjectScopeWhere(req.user, perm.scope);
  const checks = await prisma.qualityInspection.findMany({
    where: { project: projWhere },
    include: {
      project: { select: { id: true, name: true, projectNumber: true } }
    },
    orderBy: [{ inspectionDate: 'desc' }, { createdAt: 'desc' }]
  });
  res.json(checks);
});

router.post('/quality-checks', auth(EXECUTION_ROLES), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    stageName: z.string().min(2),
    inspectionDate: z.string().default(new Date().toISOString().slice(0, 10)),
    checklistJson: z.array(z.object({ item: z.string(), passed: z.boolean() })).default([]),
    score: z.coerce.number().int().min(0).max(100).default(90),
    status: z.enum(['PASSED', 'RECTIFICATION_REQUIRED', 'FAILED']).default('PASSED'),
    snagNotes: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid inspection data' });

  const qc = await prisma.qualityInspection.create({
    data: {
      ...parsed.data,
      inspectionNumber: makeDocNumber('QC'),
      inspectorName: req.user.name
    },
    include: { project: { select: { id: true, name: true, projectNumber: true } } }
  });
  await recordAudit(req.user.id, 'QUALITY_INSPECTION', 'QualityInspection', qc.id, `${qc.inspectionNumber} ${qc.status}`);
  res.status(201).json(qc);
});

router.patch('/quality-checks/:id', auth(EXECUTION_ROLES), async (req, res) => {
  const schema = z.object({
    status: z.enum(['PASSED', 'RECTIFICATION_REQUIRED', 'FAILED']),
    score: z.coerce.number().int().min(0).max(100).optional(),
    snagNotes: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid quality update' });

  const updated = await prisma.qualityInspection.update({
    where: { id: req.params.id },
    data: {
      ...parsed.data,
      rectifiedAt: parsed.data.status === 'PASSED' ? new Date() : null
    },
    include: { project: { select: { id: true, name: true, projectNumber: true } } }
  });
  await recordAudit(req.user.id, 'QUALITY_UPDATED', 'QualityInspection', updated.id, `${updated.inspectionNumber} -> ${updated.status}`);
  res.json(updated);
});

// ── PROJECT CHANGE ORDERS ─────────────────────────────────────────────────────
router.get('/change-orders', auth(), async (req, res) => {
  const isCustomer = isCustomerRole(req.user.role);
  const perm = !isCustomer ? await checkUserPermission(req.user, 'projects', 'VIEW') : { allowed: true, scope: 'OWN' };
  if (!perm.allowed) return res.status(403).json({ message: 'Access denied: missing permission projects.view' });
  const projWhere = isCustomer ? { customerId: req.user.id } : buildProjectScopeWhere(req.user, perm.scope);
  const orders = await prisma.projectChangeOrder.findMany({
    where: { project: projWhere },
    include: { project: { select: { id: true, name: true, projectNumber: true } } },
    orderBy: { createdAt: 'desc' }
  });
  res.json(orders);
});

router.post('/change-orders', auth(), requirePermission('projects', 'EDIT'), async (req, res) => {
  const schema = z.object({
    projectId: z.string().min(1),
    title: z.string().min(3),
    description: z.string().optional(),
    costDelta: z.coerce.number(),
    timelineDeltaDays: z.coerce.number().int().default(0)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid change order' });

  const co = await prisma.projectChangeOrder.create({
    data: {
      ...parsed.data,
      changeNumber: makeDocNumber('CO'),
      requestedBy: req.user.name,
      status: 'PENDING'
    },
    include: { project: { select: { id: true, name: true, projectNumber: true } } }
  });
  await recordAudit(req.user.id, 'CHANGE_ORDER_CREATED', 'ProjectChangeOrder', co.id, `${co.changeNumber} ₹${co.costDelta}`);
  res.status(201).json(co);
});

router.patch('/change-orders/:id', auth(['SUPER_ADMIN', 'ADMIN', 'PROJECT_MANAGER']), async (req, res) => {
  const status = z.enum(['APPROVED', 'REJECTED']).safeParse(req.body.status);
  if (!status.success) return res.status(400).json({ message: 'Invalid change order status' });

  const existing = await prisma.projectChangeOrder.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ message: 'Change order not found' });
  if (existing.status !== 'PENDING') return res.status(409).json({ message: 'Change order already finalized' });

  const updated = await prisma.$transaction(async (tx) => {
    const co = await tx.projectChangeOrder.update({
      where: { id: existing.id },
      data: { status: status.data, approvedBy: req.user.name }
    });
    if (status.data === 'APPROVED' && existing.costDelta !== 0) {
      await tx.project.update({
        where: { id: existing.projectId },
        data: { budget: { increment: existing.costDelta } }
      });
    }
    return co;
  });

  await recordAudit(req.user.id, `CHANGE_ORDER_${status.data}`, 'ProjectChangeOrder', updated.id, updated.changeNumber);
  res.json(updated);
});

// ── PROJECT HANDOVER READINESS & COMPLETION ───────────────────────────────────
router.get('/handover/:projectId', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.projectId, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const [designs, tasks, qualityChecks, invoices, workOrders] = await Promise.all([
    prisma.designVersion.findMany({ where: { projectId: project.id } }),
    prisma.task.findMany({ where: { projectId: project.id } }),
    prisma.qualityInspection.findMany({ where: { projectId: project.id } }),
    prisma.invoice.findMany({ where: { projectId: project.id } }),
    prisma.workOrder.findMany({ where: { projectId: project.id } })
  ]);

  const designApproved = designs.some((d) => ['APPROVED', 'LOCKED'].includes(d.status));
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED').length;
  const openSnags = qualityChecks.filter((q) => q.status !== 'PASSED').length;
  const unpaidAmount = invoices.filter((i) => i.status !== 'PAID').reduce((s, i) => s + i.totalAmount, 0);

  res.json({
    project: { id: project.id, name: project.name, projectNumber: project.projectNumber, status: project.status, progressPct: project.progressPct },
    checklist: {
      designApproved,
      tasksTotal: tasks.length,
      tasksCompleted: completedTasks,
      qualityChecksTotal: qualityChecks.length,
      openSnags,
      workOrdersCount: workOrders.length,
      unpaidAmount
    },
    readyForHandover: designApproved && openSnags === 0 && (tasks.length === 0 || completedTasks === tasks.length)
  });
});

router.post('/handover/:projectId/complete', auth(['SUPER_ADMIN', 'ADMIN', 'PROJECT_MANAGER']), async (req, res) => {
  const project = await prisma.project.findUnique({ where: { id: req.params.projectId } });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const updated = await prisma.project.update({
    where: { id: project.id },
    data: { status: 'HANDOVER', progressPct: 100 }
  });
  await prisma.notification.create({
    data: {
      userId: project.customerId,
      title: `Project Handover Complete — ${project.projectNumber}`,
      message: `${project.name} has passed quality inspection and entered official Project Handover & Warranty period.`,
      type: 'HANDOVER'
    }
  });
  await recordAudit(req.user.id, 'PROJECT_HANDOVER', 'Project', project.id, `${project.projectNumber} handed over`);
  res.json(updated);
});

export default router;
