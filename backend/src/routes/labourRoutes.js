import express from 'express';
import { z } from 'zod';
import { auth, recordAudit } from '../middleware/auth.js';
import { prisma, WORKFORCE_ROLES, makeDocNumber } from '../utils/roles.js';

const router = express.Router();

// Strictly workforce/admin staff only — never exposed to customers
router.get('/workers', auth(WORKFORCE_ROLES), async (req, res) => {
  const workers = await prisma.labourWorker.findMany({
    where: { companyId: req.user.companyId || 'default' },
    include: {
      vendor: { select: { id: true, name: true } },
      assignments: { where: { status: 'ACTIVE' }, include: { project: { select: { id: true, name: true, projectNumber: true } } } },
      _count: { select: { attendance: true, payments: true } }
    },
    orderBy: { workerCode: 'asc' }
  });
  res.json(workers);
});

router.post('/workers', auth(WORKFORCE_ROLES), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    phone: z.string().optional(),
    skillType: z.string().min(2),
    skillLevel: z.enum(['SKILLED', 'SEMI_SKILLED', 'HELPER']).default('SKILLED'),
    dailyWage: z.coerce.number().positive(),
    overtimeRate: z.coerce.number().nonnegative().default(150),
    aadhaarLast4: z.string().optional(),
    city: z.string().default('Bengaluru'),
    vendorId: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid worker profile' });

  const worker = await prisma.labourWorker.create({
    data: {
      ...parsed.data,
      companyId: req.user.companyId || 'default',
      vendorId: parsed.data.vendorId || null,
      workerCode: makeDocNumber('LBR')
    }
  });
  await recordAudit(req.user.id, 'LABOUR_ADDED', 'LabourWorker', worker.id, `${worker.workerCode} ${worker.name}`);
  res.status(201).json(worker);
});

router.patch('/workers/:id', auth(WORKFORCE_ROLES), async (req, res) => {
  const schema = z.object({
    dailyWage: z.coerce.number().positive().optional(),
    overtimeRate: z.coerce.number().nonnegative().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    skillLevel: z.enum(['SKILLED', 'SEMI_SKILLED', 'HELPER']).optional(),
    phone: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid worker update' });

  const existing = await prisma.labourWorker.findFirst({ where: { id: req.params.id, companyId: req.user.companyId || 'default' } });
  if (!existing) return res.status(404).json({ message: 'Worker not found' });
  const updated = await prisma.labourWorker.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(updated);
});

// ── DAILY ATTENDANCE ───────────────────────────────────────────────────────────
router.get('/attendance', auth(WORKFORCE_ROLES), async (req, res) => {
  const { date, projectId, workerId } = req.query;
  const rows = await prisma.labourAttendance.findMany({
    where: {
      worker: { companyId: req.user.companyId || 'default' },
      ...(date ? { attendanceDate: String(date) } : {}),
      ...(projectId ? { projectId: String(projectId) } : {}),
      ...(workerId ? { workerId: String(workerId) } : {})
    },
    include: {
      worker: { select: { id: true, workerCode: true, name: true, skillType: true, dailyWage: true, overtimeRate: true } }
    },
    orderBy: [{ attendanceDate: 'desc' }, { createdAt: 'desc' }],
    take: 150
  });
  res.json(rows);
});

router.post('/attendance', auth(WORKFORCE_ROLES), async (req, res) => {
  const schema = z.object({
    workerId: z.string().min(1),
    projectId: z.string().optional(),
    attendanceDate: z.string().default(new Date().toISOString().slice(0, 10)),
    status: z.enum(['PRESENT', 'HALF_DAY', 'ABSENT']).default('PRESENT'),
    hoursWorked: z.coerce.number().min(0).max(24).default(8),
    overtimeHours: z.coerce.number().min(0).max(12).default(0),
    notes: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid attendance payload' });

  const worker = await prisma.labourWorker.findFirst({ where: { id: parsed.data.workerId, companyId: req.user.companyId || 'default' } });
  if (!worker) return res.status(404).json({ message: 'Worker not found' });
  if (parsed.data.projectId) {
    const project = await prisma.project.findFirst({ where: { id: parsed.data.projectId, companyId: req.user.companyId || 'default' } });
    if (!project) return res.status(404).json({ message: 'Project not found' });
  }

  const existing = await prisma.labourAttendance.findFirst({
    where: { workerId: parsed.data.workerId, projectId: parsed.data.projectId || null, attendanceDate: parsed.data.attendanceDate }
  });

  const record = existing
    ? await prisma.labourAttendance.update({
        where: { id: existing.id },
        data: { ...parsed.data, recordedBy: req.user.name },
        include: { worker: { select: { id: true, workerCode: true, name: true, skillType: true } } }
      })
    : await prisma.labourAttendance.create({
        data: { ...parsed.data, recordedBy: req.user.name },
        include: { worker: { select: { id: true, workerCode: true, name: true, skillType: true } } }
      });

  res.status(existing ? 200 : 201).json(record);
});

// ── PROJECT LABOUR ALLOCATION ──────────────────────────────────────────────────
router.get('/assignments', auth(WORKFORCE_ROLES), async (req, res) => {
  const assignments = await prisma.labourAssignment.findMany({
    where: { worker: { companyId: req.user.companyId || 'default' }, project: { companyId: req.user.companyId || 'default' } },
    include: {
      worker: { select: { id: true, workerCode: true, name: true, skillType: true, skillLevel: true, dailyWage: true } },
      project: { select: { id: true, name: true, projectNumber: true, location: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(assignments);
});

router.post('/assignments', auth(WORKFORCE_ROLES), async (req, res) => {
  const schema = z.object({
    workerId: z.string().min(1),
    projectId: z.string().min(1),
    workOrderId: z.string().optional(),
    roleOnSite: z.string().optional(),
    startDate: z.string().default(new Date().toISOString().slice(0, 10))
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid allocation payload' });

  const [worker, project] = await Promise.all([
    prisma.labourWorker.findFirst({ where: { id: parsed.data.workerId, companyId: req.user.companyId || 'default' } }),
    prisma.project.findFirst({ where: { id: parsed.data.projectId, companyId: req.user.companyId || 'default' } })
  ]);
  if (!worker || !project) return res.status(404).json({ message: 'Worker or project not found' });

  const assignment = await prisma.labourAssignment.create({
    data: { ...parsed.data, status: 'ACTIVE' },
    include: {
      worker: { select: { id: true, workerCode: true, name: true, skillType: true } },
      project: { select: { id: true, name: true, projectNumber: true } }
    }
  });
  await recordAudit(req.user.id, 'LABOUR_ALLOCATED', 'LabourAssignment', assignment.id, `${assignment.worker.name} -> ${assignment.project.projectNumber}`);
  res.status(201).json(assignment);
});

router.patch('/assignments/:id', auth(WORKFORCE_ROLES), async (req, res) => {
  const status = z.enum(['ACTIVE', 'COMPLETED']).safeParse(req.body.status);
  if (!status.success) return res.status(400).json({ message: 'Invalid assignment status' });
  const assignment = await prisma.labourAssignment.findFirst({
    where: { id: req.params.id, worker: { companyId: req.user.companyId || 'default' }, project: { companyId: req.user.companyId || 'default' } }
  });
  if (!assignment) return res.status(404).json({ message: 'Assignment not found' });
  const updated = await prisma.labourAssignment.update({
    where: { id: req.params.id },
    data: { status: status.data, endDate: status.data === 'COMPLETED' ? new Date().toISOString().slice(0, 10) : null }
  });
  res.json(updated);
});

// ── WAGE & ADVANCE PAYMENTS ────────────────────────────────────────────────────
router.get('/payments', auth(WORKFORCE_ROLES), async (req, res) => {
  const payments = await prisma.labourPayment.findMany({
    where: { worker: { companyId: req.user.companyId || 'default' } },
    include: {
      worker: { select: { id: true, workerCode: true, name: true, skillType: true, dailyWage: true, advanceBalance: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(payments);
});

router.post('/payments', auth(WORKFORCE_ROLES), async (req, res) => {
  const schema = z.object({
    workerId: z.string().min(1),
    projectId: z.string().optional(),
    periodStart: z.string().default(new Date().toISOString().slice(0, 10)),
    periodEnd: z.string().default(new Date().toISOString().slice(0, 10)),
    daysWorked: z.coerce.number().min(0).default(0),
    overtimeHours: z.coerce.number().min(0).default(0),
    advanceDeducted: z.coerce.number().min(0).default(0),
    advanceAmount: z.coerce.number().min(0).default(0),
    paymentType: z.enum(['WAGE', 'ADVANCE']).default('WAGE'),
    paymentMode: z.string().default('UPI'),
    paidDate: z.string().default(new Date().toISOString().slice(0, 10)),
    notes: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid wage payment details' });

  const worker = await prisma.labourWorker.findFirst({ where: { id: parsed.data.workerId, companyId: req.user.companyId || 'default' } });
  if (!worker) return res.status(404).json({ message: 'Worker not found' });
  if (parsed.data.projectId) {
    const project = await prisma.project.findFirst({ where: { id: parsed.data.projectId, companyId: req.user.companyId || 'default' } });
    if (!project) return res.status(404).json({ message: 'Project not found' });
  }

  const result = await prisma.$transaction(async (tx) => {
    if (parsed.data.paymentType === 'ADVANCE') {
      const adv = parsed.data.advanceAmount || parsed.data.daysWorked;
      if (adv <= 0) throw new Error('Advance amount must be positive');
      await tx.labourWorker.update({
        where: { id: worker.id },
        data: { advanceBalance: { increment: adv } }
      });
      return tx.labourPayment.create({
        data: {
          workerId: worker.id,
          projectId: parsed.data.projectId || null,
          periodStart: parsed.data.periodStart,
          periodEnd: parsed.data.periodEnd,
          daysWorked: 0,
          overtimeHours: 0,
          grossWage: adv,
          advanceDeducted: 0,
          netPaid: adv,
          paymentType: 'ADVANCE',
          paymentMode: parsed.data.paymentMode,
          paidDate: parsed.data.paidDate,
          notes: parsed.data.notes || 'Cash/UPI advance issued'
        },
        include: { worker: { select: { id: true, workerCode: true, name: true, advanceBalance: true } } }
      });
    }

    const grossWage = Math.round((parsed.data.daysWorked * worker.dailyWage + parsed.data.overtimeHours * worker.overtimeRate) * 100) / 100;
    const deduction = Math.min(worker.advanceBalance, parsed.data.advanceDeducted);
    const netPaid = Math.max(0, Math.round((grossWage - deduction) * 100) / 100);

    if (deduction > 0) {
      await tx.labourWorker.update({
        where: { id: worker.id },
        data: { advanceBalance: { decrement: deduction } }
      });
    }

    return tx.labourPayment.create({
      data: {
        workerId: worker.id,
        projectId: parsed.data.projectId || null,
        periodStart: parsed.data.periodStart,
        periodEnd: parsed.data.periodEnd,
        daysWorked: parsed.data.daysWorked,
        overtimeHours: parsed.data.overtimeHours,
        grossWage,
        advanceDeducted: deduction,
        netPaid,
        paymentType: 'WAGE',
        paymentMode: parsed.data.paymentMode,
        paidDate: parsed.data.paidDate,
        notes: parsed.data.notes
      },
      include: { worker: { select: { id: true, workerCode: true, name: true, advanceBalance: true } } }
    });
  });

  await recordAudit(req.user.id, `LABOUR_${parsed.data.paymentType}`, 'LabourPayment', result.id, `${worker.name} ₹${result.netPaid}`);
  res.status(201).json(result);
});

export default router;
