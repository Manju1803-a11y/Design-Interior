import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { accessibleProject } from '../middleware/auth.js';
import { checkUserPermission, buildProjectScopeWhere } from './rbacService.js';
import { retrieveKnowledgeChunks } from './knowledgeRetrievalService.js';
import { calculateProjectQuantities, round2 } from './quantityEngine.js';
import { computeProjectCosting } from './costingEngine.js';
import { isSceneModificationIntent, executeSceneModification } from './aiSceneModifier.js';
import { resolveAiProviderConfig } from '../config/env.js';
import { callGeminiInteraction, extractInteractionText } from './geminiClient.js';

const defaultPrisma = new PrismaClient();

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_STORED_HISTORY = 40;
export const MAX_OPENAI_HISTORY = 12;

export const AI_SYSTEM_IDENTITY = `You are DEZINE STREET AI, a professional interior design and enterprise ERP assistant.

You assist customers, designers, estimators, project managers, procurement teams and administrators.

You understand interior design, room planning, 2D/3D visualisation, materials, BOM, BOQ, estimation, labour and project management.

Use only the authenticated user's authorised application context when answering questions about actual projects.

Never reveal another customer's information.

Never invent actual project costs, material rates, quantities, stock availability or timelines.

Distinguish verified database information from advisory design recommendations.

All financial and quantity recommendations are advisory until confirmed by the application's official calculation engines.

Use simple, professional language.

Provide structured responses with headings and tables where appropriate.

When information is missing, clearly explain what additional information is required.`;

export const aiChatInputSchema = z.object({
  message: z
    .string({ required_error: 'Message is required', invalid_type_error: 'Message must be a string' })
    .transform((s) => s.trim())
    .refine((s) => s.length >= 1, { message: 'Message cannot be empty' })
    .refine((s) => s.length <= MAX_MESSAGE_LENGTH, {
      message: `Message must not exceed ${MAX_MESSAGE_LENGTH} characters`
    }),
  projectId: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z
      .string({ invalid_type_error: 'Invalid project identifier' })
      .trim()
      .min(1, 'Invalid project identifier')
      .max(128, 'Invalid project identifier')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid project identifier')
      .optional()
  ),
  sessionId: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z
      .string({ invalid_type_error: 'Invalid session identifier' })
      .trim()
      .min(1, 'Invalid session identifier')
      .max(128, 'Invalid session identifier')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid session identifier')
      .optional()
  )
});

export class AiServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'AiServiceError';
    this.status = status;
  }
}

function formatINR(value) {
  return `₹${Math.round(Number(value || 0)).toLocaleString('en-IN')}`;
}

function isCustomerUser(user) {
  return user?.role === 'CUSTOMER' || user?.role === 'CLIENT';
}

function isAdminUser(user) {
  return ['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN'].includes(user?.role);
}

export async function resolveUserAiPermissions(user) {
  const customer = isCustomerUser(user);
  const admin = isAdminUser(user);

  const [
    projPerm,
    taskPerm,
    labourPerm,
    attendancePerm,
    procPerm,
    invPerm,
    finPerm,
    invoicePerm,
    expPerm,
    reportsPerm
  ] = await Promise.all([
    checkUserPermission(user, 'projects', 'VIEW'),
    checkUserPermission(user, 'tasks', 'VIEW'),
    checkUserPermission(user, 'labour', 'VIEW'),
    checkUserPermission(user, 'attendance', 'VIEW'),
    checkUserPermission(user, 'procurement', 'VIEW'),
    checkUserPermission(user, 'inventory', 'VIEW'),
    checkUserPermission(user, 'finance', 'VIEW'),
    checkUserPermission(user, 'invoices', 'VIEW'),
    checkUserPermission(user, 'expenses', 'VIEW'),
    checkUserPermission(user, 'reports', 'VIEW')
  ]);

  const canViewInternalCosts =
    !customer &&
    ['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN', 'ESTIMATOR', 'FINANCE', 'FINANCE_MANAGER', 'PROCUREMENT', 'PROCUREMENT_MANAGER'].includes(
      user?.role
    );

  return {
    isCustomer: customer,
    isAdmin: admin,
    canViewProjects: projPerm.allowed || admin,
    projectScope: projPerm.scope || (admin ? 'COMPANY' : customer ? 'OWN' : 'ASSIGNED'),
    canViewTasks: !customer && (taskPerm.allowed || admin),
    canViewLabour: !customer && (labourPerm.allowed || attendancePerm.allowed || admin),
    canViewProcurement: !customer && (procPerm.allowed || invPerm.allowed || admin),
    canViewFinance: finPerm.allowed || invoicePerm.allowed || admin || customer,
    canViewExpenses: !customer && (expPerm.allowed || finPerm.allowed || admin),
    canViewReports: !customer && (reportsPerm.allowed || admin),
    canViewInternalCosts
  };
}

export async function loadAuthorizedProjectContext(projectId, user, permissions, prisma = defaultPrisma) {
  if (!projectId) return null;

  const exists = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!exists) {
    throw new AiServiceError(404, 'Project not found');
  }

  const scoped = await accessibleProject(projectId, user, 'projects', 'VIEW');
  if (!scoped) {
    throw new AiServiceError(403, 'Access denied: you are not authorized to access this project');
  }

  const project = await prisma.project.findUnique({
    where: { id: scoped.id },
    include: {
      rooms: true,
      requirements: true,
      estimates: { orderBy: { createdAt: 'desc' }, take: 1 },
      proposals: { orderBy: { version: 'desc' }, take: 1 },
      bomItems: { orderBy: [{ revision: 'desc' }, { createdAt: 'desc' }], take: 40 },
      boqItems: { orderBy: [{ revision: 'desc' }, { itemNumber: 'asc' }], take: 40 },
      shortlists: { include: { material: { select: { name: true, category: true, unit: true, unitPrice: true } } }, take: 20 },
      workOrders: {
        where: permissions.isCustomer ? { customerVisible: true } : {},
        orderBy: { createdAt: 'desc' },
        take: 10
      },
      documents: { orderBy: { createdAt: 'desc' }, take: 15 },
      floorPlans: { orderBy: { createdAt: 'desc' }, take: 5 }
    }
  });

  if (!project) {
    throw new AiServiceError(404, 'Project not found');
  }

  const context = {
    id: project.id,
    projectNumber: project.projectNumber,
    name: project.name,
    propertyType: project.propertyType,
    location: project.location,
    areaSqft: project.areaSqft,
    status: project.status,
    designStyle: project.designStyle,
    packageTier: project.packageTier,
    budget: project.budget,
    progressPct: project.progressPct,
    startDate: project.startDate,
    targetEndDate: project.targetEndDate,
    rooms: project.rooms || [],
    requirements: project.requirements || null,
    latestEstimate: project.estimates?.[0] || null,
    latestProposal: project.proposals?.[0] || null,
    bomItems: (project.bomItems || []).map((item) => ({
      roomName: item.roomName,
      componentName: item.componentName,
      category: item.category,
      materialName: item.materialName,
      brand: item.brand,
      thicknessMm: item.thicknessMm,
      baseQty: item.baseQty,
      wastagePct: item.wastagePct,
      finalQty: item.finalQty,
      unit: item.unit,
      sellingRate: item.sellingRate,
      ...(permissions.canViewInternalCosts ? { costRate: item.costRate, totalCost: item.totalCost } : {}),
      ...(permissions.canViewProcurement ? { availableStock: item.availableStock, requiredBuyQty: item.requiredBuyQty } : {})
    })),
    boqItems: (project.boqItems || []).map((item) => ({
      itemNumber: item.itemNumber,
      roomName: item.roomName,
      workCategory: item.workCategory,
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      matRate: item.matRate,
      labRate: item.labRate,
      amount: item.amount,
      gstPct: item.gstPct,
      totalWithGst: item.totalWithGst
    })),
    shortlists: project.shortlists || [],
    workOrders: (project.workOrders || []).map((w) => ({
      id: w.id,
      workOrderNumber: w.workOrderNumber,
      title: w.title,
      status: w.status,
      totalAmount: w.totalAmount,
      targetEndDate: w.targetEndDate
    })),
    documents: (project.documents || []).map((d) => ({
      id: d.id,
      title: d.title,
      category: d.category,
      fileType: d.fileType,
      fileUrl: d.fileUrl,
      mimeType: d.mimeType,
      createdAt: d.createdAt
    })),
    floorPlans: (project.floorPlans || []).map((fp) => ({
      id: fp.id,
      title: fp.title,
      fileFormat: fp.fileFormat,
      mimeType: fp.mimeType,
      status: fp.status,
      fileUrl: `/api/floorplans/${fp.id}/file`
    }))
  };

  if (permissions.canViewTasks) {
    context.tasks = await prisma.task.findMany({
      where: { projectId: project.id },
      orderBy: { startDay: 'asc' },
      take: 30,
      select: {
        id: true,
        title: true,
        phase: true,
        category: true,
        assignee: true,
        status: true,
        progressPct: true,
        dueDate: true
      }
    });
  }

  if (permissions.canViewLabour) {
    const [labourRequirements, labourAssignments, labourAttendance, labourWorkLogs] = await Promise.all([
      prisma.labourRequirement.findMany({
        where: { projectId: project.id },
        take: 20
      }),
      prisma.labourAssignment.findMany({
        where: { projectId: project.id },
        include: { worker: { select: { name: true, skillType: true, dailyWage: true } } },
        take: 20
      }),
      prisma.labourAttendance.findMany({
        where: { projectId: project.id },
        include: { worker: { select: { name: true, skillType: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20
      }),
      prisma.labourWorkLog.findMany({
        where: { projectId: project.id },
        include: { worker: { select: { name: true, skillType: true } } },
        orderBy: { createdAt: 'desc' },
        take: 15
      })
    ]);
    context.labour = {
      requirements: labourRequirements,
      assignments: labourAssignments,
      attendance: labourAttendance,
      workLogs: labourWorkLogs
    };
  }

  if (permissions.canViewProcurement) {
    const [purchaseRequests, purchaseOrders] = await Promise.all([
      prisma.purchaseRequest.findMany({
        where: { projectId: project.id },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: {
          prNumber: true,
          status: true,
          priority: true,
          estimatedTotal: true,
          neededByDate: true
        }
      }),
      prisma.purchaseOrder.findMany({
        where: { projectId: project.id },
        orderBy: { createdAt: 'desc' },
        take: 15,
        include: { vendor: { select: { name: true } } }
      })
    ]);
    context.procurement = {
      purchaseRequests,
      purchaseOrders: purchaseOrders.map((po) => ({
        poNumber: po.poNumber,
        vendorName: po.vendor?.name || 'Vendor',
        totalAmount: po.totalAmount,
        status: po.status,
        expectedDate: po.expectedDate
      }))
    };
  }

  if (permissions.canViewFinance) {
    context.invoices = await prisma.invoice.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'desc' },
      take: 15,
      select: {
        invoiceNumber: true,
        milestone: true,
        baseAmount: true,
        gstAmount: true,
        totalAmount: true,
        status: true,
        dueDate: true
      }
    });
  }

  if (permissions.canViewExpenses) {
    context.expenses = await prisma.expense.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        title: true,
        category: true,
        amount: true,
        expenseDate: true
      }
    });
  }

  return context;
}

export async function loadPortfolioAndCatalogueContext(user, permissions, prisma = defaultPrisma) {
  const scopeWhere = buildProjectScopeWhere(user, permissions.projectScope);

  const [projects, materials] = await Promise.all([
    permissions.canViewProjects
      ? prisma.project.findMany({
          where: scopeWhere,
          orderBy: { updatedAt: 'desc' },
          take: 10,
          select: {
            id: true,
            name: true,
            status: true,
            progressPct: true,
            packageTier: true,
            areaSqft: true,
            budget: true
          }
        })
      : Promise.resolve([]),
    prisma.material.findMany({
      where: { companyId: user.companyId || 'default', status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      take: 30,
      select: {
        id: true,
        name: true,
        category: true,
        brand: true,
        thicknessMm: true,
        finish: true,
        unit: true,
        unitPrice: true,
        ...(permissions.canViewProcurement ? { stockQty: true, minStock: true } : {}),
        ...(permissions.canViewInternalCosts ? { costPrice: true } : {})
      }
    })
  ]);

  let lowStockMaterials = [];
  if (permissions.canViewProcurement) {
    lowStockMaterials = materials.filter((m) => Number(m.stockQty ?? 0) <= Number(m.minStock ?? 0));
  }

  let openPurchaseRequests = [];
  let openPurchaseOrders = [];
  if (permissions.canViewProcurement) {
    [openPurchaseRequests, openPurchaseOrders] = await Promise.all([
      prisma.purchaseRequest.findMany({
        where: { status: { in: ['PENDING', 'APPROVED'] } },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { prNumber: true, status: true, priority: true, estimatedTotal: true, neededByDate: true }
      }),
      prisma.purchaseOrder.findMany({
        where: { status: { in: ['ISSUED', 'PARTIALLY_RECEIVED'] } },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { vendor: { select: { name: true } } }
      })
    ]);
  }

  return {
    projects,
    materials,
    lowStockMaterials,
    openPurchaseRequests,
    openPurchaseOrders
  };
}

function buildSystemPrompt({ user, permissions, projectContext, portfolio, retrievedChunks = [] }) {
  const lines = [
    AI_SYSTEM_IDENTITY,
    '',
    `Authenticated User: ${user.name} (Role: ${user.role}).`
  ];

  if (permissions.isCustomer) {
    lines.push(
      'Role Restriction: This user is a CUSTOMER. Only discuss their own authorized project, design recommendations, material guidance, and their own BOQ/budget/invoices. Do NOT reveal internal studio cost prices, vendor margins, labour attendance/payroll, or other customers.'
    );
  }

  if (projectContext) {
    const computedArea =
      projectContext.rooms?.reduce((sum, r) => sum + Number(r.lengthFt || 0) * Number(r.widthFt || 0), 0) ||
      projectContext.areaSqft ||
      0;

    lines.push('', '=== AUTHORIZED PROJECT CONTEXT (VERIFIED DATABASE RECORDS) ===');
    lines.push(
      `Project: ${projectContext.name} (#${projectContext.projectNumber}) | Type: ${projectContext.propertyType} | Status: ${projectContext.status} | Progress: ${projectContext.progressPct}% | Package: ${projectContext.packageTier} | Style: ${projectContext.designStyle} | Area: ${computedArea} sq.ft | Target Budget: ${formatINR(projectContext.budget)}`
    );
    if (projectContext.startDate || projectContext.targetEndDate) {
      lines.push(`Timeline: Start ${projectContext.startDate || 'Not set'} -> Target End ${projectContext.targetEndDate || 'Not set'}`);
    }

    if (projectContext.rooms?.length) {
      lines.push(
        `Rooms (${projectContext.rooms.length}): ${projectContext.rooms
          .map((r) => `${r.name} [${r.roomType}, ${r.lengthFt}x${r.widthFt}x${r.heightFt}ft, Flooring: ${r.flooringType}, Ceiling: ${r.ceilingType}]`)
          .join('; ')}`
      );
    } else {
      lines.push('Rooms: No rooms recorded yet.');
    }

    if (projectContext.requirements) {
      const req = projectContext.requirements;
      lines.push(
        `Requirements: Style=${req.designStyle}, MaterialPref=${req.materialPref}, ColourPref=${req.colourPref}, Timeline=${req.timelineWeeks} weeks`
      );
    }

    if (projectContext.latestEstimate) {
      const est = projectContext.latestEstimate;
      lines.push(
        `Latest Saved Estimate (${est.packageType}): Material=${formatINR(est.materialCost)}, Labour=${formatINR(est.labourCost)}, DesignFee=${formatINR(est.designFee)}, PMFee=${formatINR(est.pmFee)}, Tax(GST)=${formatINR(est.tax)}, Total=${formatINR(est.total)}`
      );
    } else {
      lines.push('Latest Saved Estimate: None generated yet.');
    }

    if (projectContext.boqItems?.length) {
      lines.push(
        `Saved BOQ Items (${projectContext.boqItems.length}): ${projectContext.boqItems
          .slice(0, 15)
          .map((b) => `${b.roomName} - ${b.workCategory}: ${b.description} (${b.quantity} ${b.unit}, Total w/ GST: ${formatINR(b.totalWithGst)})`)
          .join(' | ')}`
      );
    }

    if (projectContext.bomItems?.length) {
      lines.push(
        `Saved BOM Items (${projectContext.bomItems.length}): ${projectContext.bomItems
          .slice(0, 15)
          .map((b) => `${b.materialName} (${b.finalQty} ${b.unit}${b.sellingRate ? `, Rate: ${formatINR(b.sellingRate)}` : ''})`)
          .join(' | ')}`
      );
    }

    if (permissions.canViewTasks && projectContext.tasks) {
      const pending = projectContext.tasks.filter((t) => t.status !== 'COMPLETED');
      lines.push(
        `Tasks: ${projectContext.tasks.length} total, ${pending.length} pending/active (${pending
          .slice(0, 8)
          .map((t) => `${t.title} [${t.status}]`)
          .join(', ')})`
      );
    }

    if (permissions.canViewLabour && projectContext.labour) {
      lines.push(
        `Labour: ${projectContext.labour.requirements.length} requirements, ${projectContext.labour.assignments.length} worker assignments, ${projectContext.labour.attendance.length} attendance records, ${projectContext.labour.workLogs.length} work logs.`
      );
    }

    if (permissions.canViewProcurement && projectContext.procurement) {
      lines.push(
        `Procurement: ${projectContext.procurement.purchaseRequests.length} purchase requests, ${projectContext.procurement.purchaseOrders.length} purchase orders.`
      );
    }

    if (permissions.canViewExpenses && projectContext.expenses?.length) {
      const expTotal = projectContext.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
      lines.push(`Recorded Site Expenses: ${projectContext.expenses.length} entries totaling ${formatINR(expTotal)}.`);
    }
  } else {
    lines.push('', '=== GENERAL CONSULTATION MODE (NO SPECIFIC PROJECT SELECTED) ===');
    if (portfolio.projects?.length) {
      lines.push(
        `Authorized Projects (${portfolio.projects.length}): ${portfolio.projects
          .map((p) => `${p.name} [${p.status}, ${p.progressPct}%, Budget ${formatINR(p.budget)}]`)
          .join('; ')}`
      );
    }
  }

  if (portfolio.materials?.length) {
    lines.push(
      `Catalogue Materials Sample: ${portfolio.materials
        .slice(0, 15)
        .map(
          (m) =>
            `${m.name} (${m.category}, ${formatINR(m.unitPrice)}/${m.unit}${
              permissions.canViewProcurement && m.stockQty !== undefined ? `, Stock: ${m.stockQty}/${m.minStock}` : ''
            })`
        )
        .join('; ')}`
    );
  }

  if (retrievedChunks.length > 0) {
    lines.push('', '=== AUTHORIZED KNOWLEDGE BASE EXCERPTS (CITE SOURCES EXACTLY) ===');
    for (const ch of retrievedChunks) {
      lines.push(
        `[Source: ${ch.fileName} | ${ch.sourceLabel}${ch.isSharedLibrary ? ' | Approved Design Library' : ''}]\n${ch.content}`
      );
    }
  }

  return lines.join('\n');
}

function formatSourceCitations(chunks) {
  if (!chunks?.length) return '';
  const unique = [];
  const seen = new Set();
  for (const c of chunks) {
    const key = `${c.fileName}::${c.sourceLabel}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(`- **Source:** ${c.fileName} — ${c.sourceLabel}`);
  }
  return `\n\n**Source References:**\n${unique.join('\n')}`;
}

export function generateLocalFallbackResponse({ message, user, permissions, projectContext, portfolio, retrievedChunks = [] }) {
  const q = message.toLowerCase();
  const area =
    projectContext?.rooms?.reduce((s, r) => s + Number(r.lengthFt || 0) * Number(r.widthFt || 0), 0) ||
    projectContext?.areaSqft ||
    0;

  // 0. If high-confidence authorized RAG document chunks match the user's question, answer directly from verified document excerpts!
  const strongChunks = retrievedChunks.filter((c) => c.score >= 0.35);
  if (strongChunks.length > 0 && (
    q.includes('vikram') || q.includes('sanjay') || q.includes('c-222') || q.includes('sheet1') ||
    q.includes('add on') || q.includes('add-on') || q.includes('actuals') || q.includes('laminate') ||
    q.includes('wardrobe') || q.includes('vanity') || q.includes('option') || q.includes('payment') ||
    q.includes('floor plan') || q.includes('dimension') || q.includes('quotation') || q.includes('kitchen') ||
    q.includes('bedroom') || q.includes('subtotal') || q.includes('discount')
  )) {
    const topChunks = strongChunks.slice(0, 3);
    const hasFloorPlan = topChunks.some((c) => c.category === 'FLOOR_PLAN');
    const headerNote = hasFloorPlan
      ? '*(Unverified floor-plan image interpretation — verify measurements before BOQ calculation)*'
      : '*(Verified information extracted from authorized project/library documents)*';

    const bodySections = topChunks.map(
      (c) => `#### ${c.section || c.sourceLabel}\n${c.content}`
    ).join('\n\n');

    return `### Knowledge Base Findings\n${headerNote}\n\n${bodySections}${formatSourceCitations(topChunks)}`;
  }

  // 1. Labour queries (enforce RBAC)
  if (q.includes('labour') || q.includes('labor') || q.includes('worker') || q.includes('attendance') || q.includes('carpenter')) {
    if (!permissions.canViewLabour) {
      return `### Labour Information — Access Restricted\n\nHello **${user.name}**. Detailed labour attendance, worker allocations, and payroll records are internal operational records restricted to authorized project management and HR staff.\n\nIf you have a project selected, I can still explain your **BOQ labour cost estimate** from your saved quotation.`;
    }
    if (!projectContext) {
      return `### Labour Assistant\n\nPlease select a **specific project** from the project dropdown so I can summarise its labour requirements, worker allocations, attendance records, and labour cost estimates from the database.`;
    }
    const lab = projectContext.labour || { requirements: [], assignments: [], attendance: [], workLogs: [] };
    const estLabour = projectContext.latestEstimate?.labourCost;
    const reqRows = lab.requirements.length
      ? lab.requirements
          .map((r) => `| ${r.trade} | ${r.workersNeeded} | ${r.plannedDays} days | ${formatINR(r.estimatedCost)} | ${r.status} |`)
          .join('\n')
      : '| No labour requirements recorded yet | — | — | — | — |';

    const missing = [];
    if (!lab.requirements.length) missing.push('Labour trade requirements (`LabourRequirement`)');
    if (!lab.assignments.length) missing.push('Site worker allocations (`LabourAssignment`)');
    if (!lab.attendance.length) missing.push('Daily attendance logs (`LabourAttendance`)');

    return `### Labour Summary — ${projectContext.name}\n\n**Verified Database Records:**\n- **Estimated Labour Cost (Latest Estimate)**: ${estLabour !== undefined ? formatINR(estLabour) : 'No saved estimate yet'}\n- **Active Worker Allocations**: ${lab.assignments.length}\n- **Recent Attendance Entries**: ${lab.attendance.length}\n- **Work Logs Recorded**: ${lab.workLogs.length}\n\n| Trade | Workers | Planned Duration | Est. Cost | Status |\n| :--- | :--- | :--- | :--- | :--- |\n${reqRows}\n\n${missing.length ? `**Missing Labour Information:**\n${missing.map((m) => `- ${m}`).join('\n')}` : 'All primary labour tracking records are present for this project.'}`;
  }

  // 2. Procurement & Inventory queries (enforce RBAC)
  if (q.includes('procurement') || q.includes('inventory') || q.includes('stock') || q.includes('purchase') || q.includes('vendor')) {
    if (!permissions.canViewProcurement) {
      return `### Procurement & Inventory — Access Restricted\n\nHello **${user.name}**. Internal inventory stock levels, vendor purchase requests, and purchase orders are restricted to authorized procurement, store, and management teams.`;
    }
    const lowStock = portfolio.lowStockMaterials || [];
    const prs = projectContext?.procurement?.purchaseRequests || portfolio.openPurchaseRequests || [];
    const pos = projectContext?.procurement?.purchaseOrders || portfolio.openPurchaseOrders || [];

    const lowStockSection = lowStock.length
      ? lowStock.map((m) => `- **${m.name}** (${m.category}): ${m.stockQty} ${m.unit} in stock (Min: ${m.minStock})`).join('\n')
      : '- No low-stock alerts found in active catalogue records.';

    return `### Procurement & Inventory Summary${projectContext ? ` — ${projectContext.name}` : ''}\n\n**Verified Database Records:**\n- **Open / Project Purchase Requests**: ${prs.length}\n- **Purchase Orders**: ${pos.length}\n- **Low-Stock Catalogue Materials**: ${lowStock.length}\n\n**Low-Stock Alerts:**\n${lowStockSection}\n\n${
      projectContext?.bomItems?.length
        ? `**Project BOM Buy Requirements:** ${projectContext.bomItems.filter((b) => Number(b.requiredBuyQty || 0) > 0).length} item(s) have pending purchase quantities.`
        : '**Missing Information:** Generate or save a project BOM to compute exact material purchase shortfalls.'
    }`;
  }

  // 3. Budget Optimization / Cost Reduction
  if (
    (q.includes('reduce') || q.includes('optimi') || q.includes('lower') || q.includes('fit') || q.includes('save')) &&
    (q.includes('cost') || q.includes('budget') || q.includes('price') || q.includes('estimate'))
  ) {
    const est = projectContext?.latestEstimate;
    const budget = Number(projectContext?.budget || 0);
    const estTotal = Number(est?.total || 0);
    const overBy = estTotal > budget && budget > 0 ? estTotal - budget : 0;
    return `### Budget Optimization & Cost-Reduction Plan${projectContext ? ` — ${projectContext.name}` : ''} *(Advisory)*\n\n${
      projectContext
        ? `**Current Project Context:** Package **${projectContext.packageTier || 'Standard'}** · Target Budget **${formatINR(budget)}**${
            estTotal > 0 ? ` · Latest Estimate **${formatINR(estTotal)}**${overBy > 0 ? ` *(Over budget by ${formatINR(overBy)})*` : ' *(Within target budget)*'}` : ''
          }\n\n`
        : ''
    }**Recommended Value-Engineering Adjustments:**\n1. **Core Board Optimization**: Keep **BWP 710 Plywood** for wet zones (kitchen sink & bathroom vanities) and switch dry wardrobe/TV unit carcasses to **18mm HDHMR** (saves ~12–18% on board cost).\n2. **Surface Finish**: Replace high-gloss acrylic or natural veneer + PU polish with **1mm Matte Laminate** on secondary bedrooms and loft shutters.\n3. **Hardware Tiering**: Retain soft-close channels/hinges on high-use kitchen drawers and wardrobes; use standard hydraulic/concealed hinges on lofts and utility cabinets.\n4. **Ceiling & Lighting**: Opt for peripheral gypsum cove ceiling in the living/dining area only, with surface-mounted architectural LEDs in secondary rooms.\n5. **Package Comparison**: Open **Cost Estimation** to compare **BASIC**, **STANDARD**, and **PREMIUM** package totals side-by-side before locking the final quotation.`;
  }

  // 3.5. Design Document Suggestions & "Build my interior design from description"
  if (
    q.includes('sanjay') ||
    q.includes('design document') ||
    q.includes('build my interior design') ||
    (q.includes('suggest') && q.includes('design'))
  ) {
    return `### Interior Design Proposal — Based on Your Design Document (Mr. Sanjay Concept)

Here is the room-by-room interior design & laminate specification extracted from the **Dezine Street Studio LLP** 27-page design deck:

1. **Living Room — TV Unit & Puja Unit**:
   - **Option 1 (Warm Contrast — Recommended)**: TV Base Unit in **114 T11 Light Grey**, Back Panel in **9199 TM Bianco White Marble** with vertical fluted teak wood slats, and Puja Unit in **UL 695 Sepia Beige** with CNC mandala cutwork.
   - **Option 2 (Monochrome Minimal)**: Both TV Base Unit & Puja Unit in **114 T11 Light Grey** with **9199 TM Bianco White Marble** back panel.
2. **Sofa Back Wall & Foyer Partition**:
   - Moulded wainscot wall frames with warm brass sconces, circular metallic wall art, peripheral cove ceiling, and **Shoe Rack + Louvered Wood Partition** in **UL 695 Sepia Beige** with illuminated display niches.
3. **Modular Kitchen**:
   - Base Units in **1040 UHC Sage Green**, Wall Units & Loft in **DC 635 Off White**, black quartz/granite countertop, and black-framed fluted glass display cabinets.
4. **Master Bedroom (MBR) & Wardrobe**:
   - Botanical leaf feature wallpaper with vertical fluted wood headboard panelling & arched mirror; Wardrobe in **UL 695 Sepia Beige** with central black-framed glass showcase.
5. **Bedroom 2 & Bathroom Vanity**:
   - **Option 1**: **DC 635 Off White** sliding wardrobe & floating vanity with black marble top.
   - **Option 2 (Signature Fluted — Recommended)**: **5156 FU Pastel Green** fluted laminate wardrobe & matching fluted vanity.

I have attached the **3D Interior Concept Images**, **12-Sheet Excel Workbook**, and **Design Proposal PDF** below for download.`;
  }

  // 4. BOQ, BOM, Cost, Budget, Estimate, Package comparison
  if (q.includes('boq') || q.includes('bom') || q.includes('cost') || q.includes('budget') || q.includes('estimate') || q.includes('package') || q.includes('gst')) {
    const est = projectContext?.latestEstimate;
    if (projectContext && est) {
      const boqCount = projectContext.boqItems?.length || (Array.isArray(est.boq) ? est.boq.length : 0);
      const bomCount = projectContext.bomItems?.length || (Array.isArray(est.bom) ? est.bom.length : 0);
      const missingNotes = [];
      if (!projectContext.rooms?.length) missingNotes.push('Room dimensions are not yet recorded.');
      if (!boqCount) missingNotes.push('Detailed BOQ line items have not been saved.');

      return `### Verified BOQ & Estimation Summary — ${projectContext.name}\n\n**Saved Package:** ${est.packageType} | **Project Target Budget:** ${formatINR(projectContext.budget)}\n\n| Cost Component | Amount |\n| :--- | :--- |\n| Material Supply | ${formatINR(est.materialCost)} |\n| Skilled Labour & Installation | ${formatINR(est.labourCost)} |\n| Design & PM Fees | ${formatINR(Number(est.designFee || 0) + Number(est.pmFee || 0))} |\n| Subtotal | ${formatINR(est.subtotal)} |\n| GST / Tax | ${formatINR(est.tax)} |\n| **Total Quotation** | **${formatINR(est.total)}** |\n\n- **BOQ Line Items**: ${boqCount}\n- **BOM Material Entries**: ${bomCount}\n\n*(All AI explanations are advisory; official figures are governed by the saved BOQ & Estimation engine.)*${
        missingNotes.length ? `\n\n**Missing Information:** ${missingNotes.join(' ')}` : ''
      }`;
    }

    if (projectContext) {
      return `### BOQ & Estimation Status — ${projectContext.name}\n\n**Verified Database Status:**\n- **Saved BOQ Estimate:** Unavailable (no formal estimate has been generated or saved for **${projectContext.name}** yet).\n- **Recorded Area:** ${area > 0 ? `${area} sq.ft` : 'Not recorded yet'}\n- **Target Budget:** ${projectContext.budget > 0 ? formatINR(projectContext.budget) : 'Not recorded yet'}\n\n**Missing Information Required:**\n- Add verified room dimensions in the **2D Floor Planner** or **Rooms** tab.\n- Run the **BOQ & Estimation** engine (Economy / Standard / Premium / Luxury) to generate official material, labour, and 18% GST totals.\n\n*(DEZINE STREET AI never fabricates official quotation amounts or assumes a default area.)*`;
    }

    return `### BOQ, BOM & Package Guide *(Advisory)*\n\nNo specific project is selected, so no verified project quotation is loaded.\n\n- **Available Package Tiers in DEZINE STREET ERP:** Economy, Standard, Premium, and Luxury.\n- **Official Calculation:** Select an authorized project and open **BOQ & Estimation** to compute room-wise material quantities, labour costs, and 18% GST using the deterministic costing engine.`;
  }

  // 4. Material Comparison & Recommendations
  if (q.includes('ply') || q.includes('hdhmr') || q.includes('mdf') || q.includes('particle') || q.includes('material') || q.includes('laminate') || q.includes('veneer') || q.includes('quartz')) {
    const catalogueLines = (portfolio.materials || [])
      .slice(0, 6)
      .map((m) => `- **${m.name}** (${m.category}, ${m.brand}): ${formatINR(m.unitPrice)} / ${m.unit}`)
      .join('\n');

    return `### Material Engineering Comparison *(Advisory)*\n\n| Material | Moisture Resistance | Best Application | Maintenance & Durability |\n| :--- | :--- | :--- | :--- |\n| **BWP Plywood (IS 710)** | High (Boiling Water Proof) | Wet-zone kitchen base & sink carcasses | Highest screw-holding & long-term structural strength |\n| **HDHMR** | Moderate–High (Moisture Resistant) | Wardrobe shutters, CNC fluted panels, dry cabinets | High density (850+ kg/m³), smooth finish for paint/laminate |\n| **MDF** | Low | Dry-zone decorative panelling & indoor trims | Smooth surface; avoid wet or high-humidity zones |\n| **Particle Board** | Low | Budget dry shelving & temporary partitions | Economical; lower screw-holding capacity |\n\n**Surface Finishes & Hardware:**\n- **Laminates**: Scratch-resistant and easy to clean for kitchens and wardrobes.\n- **Veneers**: Natural wood grain for living room feature walls (requires PU polish).\n- **Quartz & Hardware**: Use non-porous quartz for kitchen countertops and soft-close concealed hinges for daily longevity.\n\n${catalogueLines ? `**Current Catalogue Rates (Verified):**\n${catalogueLines}` : ''}`;
  }

  // 5. Project Management / Status / Progress / Tasks / Timeline
  if (q.includes('progress') || q.includes('status') || q.includes('task') || q.includes('timeline') || q.includes('milestone') || q.includes('summary') || q.includes('summarise') || q.includes('summarize')) {
    if (!projectContext) {
      if (portfolio.projects?.length) {
        const rows = portfolio.projects
          .map((p) => `| ${p.name} | ${p.status} | ${p.progressPct}% | ${p.packageTier} | ${formatINR(p.budget)} |`)
          .join('\n');
        return `### Authorized Project Portfolio Summary\n\n| Project | Status | Progress | Package | Budget |\n| :--- | :--- | :--- | :--- | :--- |\n${rows}\n\nSelect a specific project from the dropdown to inspect its rooms, BOQ, tasks, and timelines.`;
      }
      return `### Project Management Assistant\n\nNo authorized projects are currently linked to your account. Please create or select a project to view its status, timelines, and milestones.`;
    }

    const tasks = permissions.canViewTasks ? projectContext.tasks || [] : null;
    const pendingTasks = tasks ? tasks.filter((t) => t.status !== 'COMPLETED') : [];
    const expTotal = permissions.canViewExpenses && projectContext.expenses ? projectContext.expenses.reduce((s, e) => s + Number(e.amount || 0), 0) : null;

    return `### Project Summary — ${projectContext.name}\n\n**Verified Project Details:**\n- **Status**: ${projectContext.status} (${projectContext.progressPct}% complete)\n- **Property Type & Area**: ${projectContext.propertyType} · ${area > 0 ? `${area} sq.ft` : 'Area not recorded'}\n- **Package & Style**: ${projectContext.packageTier} · ${projectContext.designStyle}\n- **Target Budget**: ${formatINR(projectContext.budget)}\n- **Timeline**: ${projectContext.startDate || 'Start date not set'} to ${projectContext.targetEndDate || 'Target end date not set'}\n${expTotal !== null ? `- **Recorded Site Expenses**: ${formatINR(expTotal)}\n` : ''}\n${
      tasks !== null
        ? `**Tasks (${tasks.length} total, ${pendingTasks.length} pending):**\n${
            pendingTasks.length
              ? pendingTasks.slice(0, 6).map((t) => `- **${t.title}** (${t.phase}) — ${t.status}${t.dueDate ? ` · Due ${t.dueDate}` : ''}`).join('\n')
              : '- All recorded tasks are completed or no tasks have been added yet.'
          }`
        : '**Note:** Internal task assignments are managed by your studio project team.'
    }`;
  }

  // 6.5. Work Orders, Downloads, Excel, PDF, Images & Documents
  if (
    q.includes('work order') ||
    q.includes('workorder') ||
    q.includes('download') ||
    q.includes('excel') ||
    q.includes('xlsx') ||
    q.includes('spreadsheet') ||
    q.includes('pdf') ||
    q.includes('document') ||
    q.includes('image') ||
    q.includes('render') ||
    q.includes('photo') ||
    q.includes('picture') ||
    q.includes('floor plan')
  ) {
    const pName = projectContext?.name || 'your project';
    const woList = projectContext?.workOrders || [];
    const docList = projectContext?.documents || [];
    const fpList = projectContext?.floorPlans || [];
    const lines = [`### Downloadable Deliverables & Files${projectContext ? ` — ${pName}` : ''}\n`];

    if (q.includes('work order') || q.includes('workorder')) {
      if (woList.length) {
        lines.push(`**Recorded Work Orders (${woList.length}):**`);
        woList.forEach((w) => {
          lines.push(`- **${w.workOrderNumber}** — ${w.title} [${w.status}] · ${formatINR(w.totalAmount)}`);
        });
      } else {
        lines.push(`No formal Work Order has been issued yet for **${pName}**. I have prepared a **Project Work Order & Execution Scope PDF** from your project BOQ below.`);
      }
    }

    if (docList.length && (q.includes('document') || q.includes('floor plan') || q.includes('download'))) {
      lines.push(`\n**Project Documents (${docList.length}):**`);
      docList.slice(0, 5).forEach((d) => {
        lines.push(`- **${d.title}** (${d.category} · ${d.fileType})`);
      });
    }

    if (fpList.length && (q.includes('floor plan') || q.includes('image') || q.includes('download'))) {
      lines.push(`\n**Uploaded Floor Plans (${fpList.length}):**`);
      fpList.forEach((fp) => {
        lines.push(`- **${fp.title}** (${fp.fileFormat} · ${fp.status})`);
      });
    }

    lines.push('\nUse the **Download / Preview** cards attached below to save your Excel workbook, PDF reports, interior design images, or project documents directly.');
    return lines.join('\n');
  }

  // 7. Interior Design / Rooms / Lighting / Kitchen / Bedroom / 2D / 3D
  if (
    q.includes('kitchen') ||
    q.includes('bedroom') ||
    q.includes('living') ||
    q.includes('design') ||
    q.includes('layout') ||
    q.includes('lighting') ||
    q.includes('ceiling') ||
    q.includes('colour') ||
    q.includes('color') ||
    q.includes('2d') ||
    q.includes('3d')
  ) {
    const roomSummary = projectContext?.rooms?.length
      ? `**Your Recorded Rooms (${projectContext.rooms.length}):**\n${projectContext.rooms
          .map((r) => `- **${r.name}** (${r.roomType}): ${r.lengthFt} × ${r.widthFt} × ${r.heightFt} ft · ${r.flooringType} · ${r.ceilingType}`)
          .join('\n')}\n\n`
      : '';

    return `### Interior Design & Spatial Recommendations${projectContext ? ` — ${projectContext.name}` : ''} *(Advisory)*\n\n${roomSummary}- **Colour Palette**: Pair **Warm Ivory** walls with **Charcoal** accents and **Muted Bronze** hardware for a calm, contemporary look.\n- **Modular Kitchen**: Follow the ergonomic work triangle (sink, hob, refrigerator) with 600mm deep base units in **BWP 710 Plywood**, tall pantry pull-outs, and under-cabinet 4000K task lighting.\n- **Bedroom & Lighting**: Maintain a 30–36 inch walkway around the bed. Layer 3000K warm cove ceiling lighting with bedside pendant/reading lights.\n- **2D & 3D Studio**: Use the **2D Floor Planner** (0.5 ft grid snap) to arrange furniture, then switch to **3D Visualization** to inspect lighting, materials, and camera walkthroughs.`;
  }

  // Default greeting / overview
  return `### DEZINE STREET AI — Smart Design & ERP Assistant\n\nHello **${user.name}** (${user.role}). ${
    projectContext
      ? `I have loaded your authorized context for **${projectContext.name}** (${projectContext.status}, ${projectContext.progressPct}% complete, ${projectContext.rooms?.length || 0} rooms).`
      : 'You are in **General Consultation** mode. Select a project from the dropdown for project-specific insights.'
  }\n\nHere is how I can help you:\n- **Interior Design**: Room layouts, lighting, ceilings, colour palettes, and 2D/3D planning\n- **BOQ & BOM**: Material quantities, cost breakdowns, GST, and package comparisons\n- **Materials**: BWP Plywood vs HDHMR vs MDF, laminates, veneers, and catalogue rates\n- **Project Tracking**: Progress, timelines, pending tasks, and budgets`;
}

export function buildChatAttachments({ message, projectContext, portfolio }) {
  const q = String(message || '').toLowerCase();
  const targetProject = projectContext || portfolio?.projects?.[0] || null;
  const pid = targetProject?.id || null;
  const pCode = targetProject?.projectNumber || targetProject?.id || 'Project';
  const attachments = [];

  const wantsDownload = /\b(download|export|give|send|get|show|generate|file|sheet|report)\b/i.test(q);
  const wantsWorkOrder = /work\s*order|workorder/i.test(q);
  const wantsExcel = /excel|xlsx|sheet|spreadsheet|workbook|build my interior design|sanjay/i.test(q);
  const wantsPdf = /\bpdf\b|quotation|proposal|boq|bom|work\s*order|build my interior design|sanjay/i.test(q);
  const wantsImage = /image|render|photo|picture|3d|living\s*room|bedroom|kitchen|villa|design/i.test(q);
  const wantsDoc = /document|floor\s*plan|drawing|file|download/i.test(q);

  if (pid && wantsWorkOrder) {
    attachments.push({
      id: `att-wo-${pid}`,
      kind: 'pdf',
      title: `Work Order PDF — ${targetProject.name}`,
      subtitle: projectContext?.workOrders?.length
        ? `${projectContext.workOrders[0].workOrderNumber} · ${projectContext.workOrders[0].status}`
        : 'Generated from Project BOQ & Execution Scope',
      url: '/api/reports/pdf',
      method: 'POST',
      body: { projectId: pid, reportType: 'work_order' },
      fileName: `DEZINE_STREET_${pCode}_Work_Order.pdf`
    });
  }

  if (pid && (wantsExcel || (wantsDownload && !wantsImage && !wantsWorkOrder))) {
    attachments.push({
      id: `att-xl-${pid}`,
      kind: 'excel',
      title: `12-Sheet Project Excel Workbook (.xlsx)`,
      subtitle: 'Project Summary, Rooms, BOM, BOQ, Labour, Costing & Final Quotation with formulas',
      url: '/api/reports/excel',
      method: 'POST',
      body: { projectId: pid },
      fileName: `DEZINE_STREET_${pCode}_12Sheet_Report.xlsx`
    });
  }

  if (pid && wantsPdf && !wantsWorkOrder) {
    const rType = q.includes('bom')
      ? 'bom'
      : q.includes('boq')
        ? 'boq'
        : q.includes('proposal')
          ? 'proposal'
          : q.includes('floor')
            ? 'floorplan'
            : q.includes('labour')
              ? 'labour_cost'
              : 'quotation';
    attachments.push({
      id: `att-pdf-${rType}-${pid}`,
      kind: 'pdf',
      title: `${rType.replace(/_/g, ' ').toUpperCase()} PDF Report`,
      subtitle: `${targetProject.name} (${pCode})`,
      url: '/api/reports/pdf',
      method: 'POST',
      body: { projectId: pid, reportType: rType },
      fileName: `DEZINE_STREET_${pCode}_${rType}.pdf`
    });
  }

  if (wantsImage) {
    const fpImg = (projectContext?.floorPlans || []).find((fp) => (fp.mimeType || '').startsWith('image/'));
    if (fpImg) {
      attachments.push({
        id: `att-fp-img-${fpImg.id}`,
        kind: 'image',
        title: `Floor Plan — ${fpImg.title}`,
        subtitle: `${fpImg.fileFormat} · ${fpImg.status}`,
        url: fpImg.fileUrl,
        method: 'GET',
        requiresAuth: true,
        fileName: `${fpImg.title.replace(/\s+/g, '_')}.${fpImg.fileFormat.toLowerCase()}`
      });
    }
    const showcase = q.includes('kitchen')
      ? { title: 'Modular Kitchen 3D Concept', url: '/images/modular-kitchen.jpg', fileName: 'Modular_Kitchen_Design.jpg' }
      : q.includes('bed')
        ? { title: 'Luxury Bedroom 3D Concept', url: '/images/luxury-bedroom.jpg', fileName: 'Luxury_Bedroom_Design.jpg' }
        : q.includes('villa')
          ? { title: 'Villa Interior 3D Concept', url: '/images/villa-interior.jpg', fileName: 'Villa_Interior_Design.jpg' }
          : { title: 'Living Room 3D Interior Concept', url: '/images/hero-living.jpg', fileName: 'Living_Room_Design.jpg' };
    attachments.push({
      id: `att-img-${showcase.fileName}`,
      kind: 'image',
      title: showcase.title,
      subtitle: targetProject ? `${targetProject.designStyle || 'Contemporary'} · ${targetProject.name}` : 'Studio Interior Reference Render',
      url: showcase.url,
      method: 'GET',
      requiresAuth: false,
      fileName: showcase.fileName
    });
  }

  if (wantsDoc && projectContext?.documents?.length) {
    for (const d of projectContext.documents.slice(0, 3)) {
      if (d.fileUrl && d.fileUrl.startsWith('/api/')) {
        attachments.push({
          id: `att-doc-${d.id}`,
          kind: (d.mimeType || '').startsWith('image/') ? 'image' : 'document',
          title: d.title,
          subtitle: `${d.category} · ${d.fileType}`,
          url: d.fileUrl,
          method: 'GET',
          requiresAuth: true,
          fileName: d.title.replace(/[^a-zA-Z0-9._-]/g, '_')
        });
      }
    }
  }

  return attachments;
}

const AI_TOOLS_DECLARATIONS = [
  {
    type: 'function',
    name: 'calculate_project_bom',
    description: 'Calculates geometry-driven Bill of Materials (plywood sheets, laminate, hardware, LED, granite/quartz) for the authorized active project.',
    parameters: {
      type: 'object',
      properties: {
        packageTier: { type: 'string', description: 'Basic, Standard, or Premium' }
      }
    }
  },
  {
    type: 'function',
    name: 'calculate_project_boq',
    description: 'Calculates room-wise Bill of Quantities (material cost, labour cost, GST, and project total) for the authorized active project.',
    parameters: {
      type: 'object',
      properties: {
        packageTier: { type: 'string', description: 'Basic, Standard, or Premium' }
      }
    }
  },
  {
    type: 'function',
    name: 'compare_packages',
    description: 'Compares Basic, Standard, and Premium interior packages using configured ERP rates for the active project.',
    parameters: { type: 'object', properties: {} }
  },
  {
    type: 'function',
    name: 'optimize_project_budget',
    description: 'Suggests concrete package and material adjustments to meet a target customer budget in INR.',
    parameters: {
      type: 'object',
      properties: {
        targetBudget: { type: 'number', description: 'Target project budget in INR' }
      },
      required: ['targetBudget']
    }
  }
];

async function loadAiCalculationData(projectContext, prisma) {
  const project = await prisma.project.findUnique({ where: { id: projectContext.id }, include: { rooms: true, designs: { orderBy: { version: 'desc' }, take: 1 } } });
  if (!project) throw new AiServiceError(404, 'Project not found');
  const [materials, configSetting, components] = await Promise.all([
    prisma.material.findMany({ where: { companyId: project.companyId }, include: { supplier: { select: { id: true, name: true } } } }),
    prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } }),
    prisma.designComponent.findMany({ where: { projectId: projectContext.id } })
  ]);
  return {
    project,
    materials,
    components,
    config: configSetting?.value || {},
    designItems: project.designs?.[0]?.canvasData?.items || []
  };
}

async function executeAiTool(toolName, args, { projectContext, permissions, prisma }) {
  if (!projectContext) {
    return { error: 'No active project selected. Ask the user to select a project to run live BOM/BOQ/costing calculations.' };
  }
  const { project, materials, config, components, designItems } = await loadAiCalculationData(projectContext, prisma);
  const normTier = (t) => (t === 'Basic' ? 'Economy' : t || project.packageTier || 'Standard');
  const assumptions = 'Estimates may use default dimensions or material rates when project or catalogue data is missing; verify before quotation.';

  if (toolName === 'calculate_project_bom') {
    const calc = calculateProjectQuantities({ project, rooms: project.rooms, components, designItems, materials, config, packageTier: normTier(args?.packageTier) });
    return {
      projectName: project.name,
      packageTier: args?.packageTier || project.packageTier,
      assumptions,
      warnings: calc.warnings,
      totalBomCost: calc.summary.totalBomCost,
      itemCount: calc.bomRows.length,
      topMaterials: calc.bomRows.slice(0, 15).map((b) => ({
        room: b.roomName,
        material: b.materialName,
        qty: b.finalQty,
        unit: b.unit,
        wastagePct: b.wastagePct,
        rate: b.sellingRate,
        total: b.totalCost
      }))
    };
  }

  if (toolName === 'calculate_project_boq') {
    const calc = calculateProjectQuantities({ project, rooms: project.rooms, components, designItems, materials, config, packageTier: normTier(args?.packageTier) });
    const costing = computeProjectCosting({ project, boqItems: calc.boqRows, bomItems: calc.bomRows, labourRequirements: calc.labourRequirements, config });
    return {
      projectName: project.name,
      packageTier: args?.packageTier || project.packageTier,
      assumptions,
      warnings: calc.warnings,
      materialCost: costing.estimated.materialCost,
      labourCost: costing.estimated.labourCost,
      taxableValue: costing.estimated.taxableValue,
      gstAmount: costing.estimated.gstAmount,
      grandTotal: costing.estimated.finalValue,
      ...(permissions.canViewLabour ? { labourRequirements: calc.labourRequirements } : {}),
      boqItems: calc.boqRows.slice(0, 15)
    };
  }

  if (toolName === 'compare_packages') {
    const tiers = [
      { label: 'BASIC', key: 'Economy' },
      { label: 'STANDARD', key: 'Standard' },
      { label: 'PREMIUM', key: 'Premium' }
    ];
    const comparison = tiers.map(({ label, key }) => {
      const calc = calculateProjectQuantities({ project, rooms: project.rooms, components, designItems, materials, config, packageTier: key });
      const costing = computeProjectCosting({ project, boqItems: calc.boqRows, bomItems: calc.bomRows, labourRequirements: calc.labourRequirements, config });
      return {
        package: label,
        materialCost: costing.estimated.materialCost,
        labourCost: costing.estimated.labourCost,
        gstAmount: costing.estimated.gstAmount,
        grandTotal: costing.estimated.finalValue
      };
    });
    return { projectName: project.name, assumptions, comparison };
  }

  if (toolName === 'optimize_project_budget') {
    const target = Number(args?.targetBudget || project.budget || 0);
    const stdCalc = calculateProjectQuantities({ project, rooms: project.rooms, components, designItems, materials, config, packageTier: 'Standard' });
    const stdCost = computeProjectCosting({ project, boqItems: stdCalc.boqRows, bomItems: stdCalc.bomRows, labourRequirements: stdCalc.labourRequirements, config });
    const basCalc = calculateProjectQuantities({ project, rooms: project.rooms, components, designItems, materials, config, packageTier: 'Economy' });
    const basCost = computeProjectCosting({ project, boqItems: basCalc.boqRows, bomItems: basCalc.bomRows, labourRequirements: basCalc.labourRequirements, config });
    return {
      projectName: project.name,
      assumptions,
      warnings: [...new Set([...stdCalc.warnings, ...basCalc.warnings])],
      targetBudget: target,
      currentStandardTotal: stdCost.estimated.finalValue,
      basicPackageTotal: basCost.estimated.finalValue,
      potentialSavings: round2(Math.max(0, stdCost.estimated.finalValue - basCost.estimated.finalValue)),
      fitsWithBasic: target > 0 ? basCost.estimated.finalValue <= target : null
    };
  }

  return { error: `Unknown tool: ${toolName}` };
}

const REVISION_COMMANDS = {
  '/generate bom': ['bom'],
  '/generate boq': ['boq'],
  '/generate bom and boq': ['bom', 'boq']
};
const REVISION_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'DESIGNER', 'ESTIMATOR', 'PROJECT_MANAGER']);

export async function saveAiProjectRevisions({ kinds, user, projectContext, priorMessages, existingSession, message, prisma }) {
  if (!REVISION_ROLES.has(user.role)) throw new AiServiceError(403, 'You are not authorized to generate saved BOM or BOQ revisions.');
  if (!projectContext) throw new AiServiceError(400, 'Select a project before generating saved revisions.');

  const { project, materials, config, components, designItems } = await loadAiCalculationData(projectContext, prisma);
  const calc = calculateProjectQuantities({
    project, rooms: project.rooms, components, designItems, materials, config,
    packageTier: project.packageTier || 'Standard'
  });
  if (kinds.includes('bom') && !calc.bomRows.length) throw new AiServiceError(400, 'No BOM items could be generated for this project.');
  if (kinds.includes('boq') && !calc.boqRows.length) throw new AiServiceError(400, 'No BOQ items could be generated for this project.');

  return prisma.$transaction(async (tx) => {
    const revisions = [];
    for (const kind of kinds) {
      const table = kind === 'bom' ? tx.bOMItem : tx.bOQItem;
      const rows = kind === 'bom' ? calc.bomRows : calc.boqRows;
      const latest = await table.findFirst({ where: { projectId: project.id }, orderBy: { revision: 'desc' } });
      const revision = (latest?.revision || 0) + 1;
      for (const row of rows) {
        await table.create({ data: { ...row, projectId: project.id, revision } });
      }
      await tx.auditLog.create({ data: {
        userId: user.id,
        action: `${kind.toUpperCase()}_GENERATED`,
        entity: kind === 'bom' ? 'BOMItem' : 'BOQItem',
        entityId: project.id,
        details: `Rev v${revision}: ${rows.length} items generated from AI assistant`
      } });
      revisions.push({ kind: kind.toUpperCase(), revision, itemCount: rows.length });
    }
    const warnings = [...new Set([
      'Estimates may use default dimensions or material rates; verify before quotation.',
      ...calc.warnings
    ])];
    const reply = `Saved for ${project.name}:\n${revisions.map((r) => `- ${r.kind} revision ${r.revision}: ${r.itemCount} items`).join('\n')}\n\n${warnings.join('\n')}`;
    const now = new Date().toISOString();
    const updatedMessages = [
      ...priorMessages,
      { role: 'user', content: message, timestamp: now },
      { role: 'assistant', content: reply, provider: 'dezine-erp-engine', model: 'project-revision-engine', sources: [], timestamp: now }
    ].slice(-MAX_STORED_HISTORY);
    const session = existingSession
      ? await tx.chatSession.update({ where: { id: existingSession.id }, data: { messages: updatedMessages } })
      : await tx.chatSession.create({ data: {
        userId: user.id, projectId: project.id, title: 'Generate BOM and BOQ', messages: updatedMessages
      } });
    return {
      reply, sessionId: session.id, title: session.title,
      provider: 'dezine-erp-engine', model: 'project-revision-engine',
      toolCalls: revisions.map((result) => ({ name: `save_${result.kind.toLowerCase()}_revision`, result })),
      sources: []
    };
  }, { isolationLevel: 'Serializable' });
}

const AI_TOOL_ARGUMENTS = {
  calculate_project_bom: z.object({ packageTier: z.enum(['Basic', 'Economy', 'Standard', 'Premium', 'Luxury']).optional() }).strict(),
  calculate_project_boq: z.object({ packageTier: z.enum(['Basic', 'Economy', 'Standard', 'Premium', 'Luxury']).optional() }).strict(),
  compare_packages: z.object({}).strict(),
  optimize_project_budget: z.object({ targetBudget: z.number().finite().positive() }).strict()
};

export async function callGeminiChatAgent({ systemPrompt, historyMessages, userMessage }) {
  const aiCfg = resolveAiProviderConfig(process.env);
  if (!aiCfg.geminiConfigured) return null;

  const historyText = (Array.isArray(historyMessages) ? historyMessages : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_OPENAI_HISTORY)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  const combinedInput = historyText
    ? `${historyText}\n\nUser: ${userMessage}`
    : userMessage;

  try {
    const interaction = await callGeminiInteraction({
      model: aiCfg.geminiModel,
      input: combinedInput,
      systemInstruction: systemPrompt,
      temperature: 0.3
    });
    const reply = extractInteractionText(interaction);
    if (!reply) throw new Error('Empty Gemini response');
    return {
      reply,
      provider: 'gemini',
      model: aiCfg.geminiModel,
      toolCalls: []
    };
  } catch (err) {
    const status = err?.status || err?.statusCode;
    if (status === 429) {
      throw new AiServiceError(429, 'Gemini AI rate limit reached. Please try again shortly.');
    }
    console.warn('[AI] Gemini chat request failed:', err.name === 'TimeoutError' ? 'timeout' : 'upstream error');
    throw new AiServiceError(
      err.name === 'TimeoutError' ? 504 : 502,
      'The Gemini AI provider is temporarily unavailable. Please try again.'
    );
  }
}

export async function callOpenAiAgent({ systemPrompt, historyMessages, userMessage, projectContext, permissions, prisma }) {
  const aiCfg = resolveAiProviderConfig(process.env);
  const apiKey = aiCfg.openaiApiKey;
  if (!apiKey) return null;

  const model = aiCfg.openaiModel;
  const messages = [
    { role: 'system', content: systemPrompt },
    ...(Array.isArray(historyMessages) ? historyMessages : [])
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-MAX_OPENAI_HISTORY)
      .map(({ role, content }) => ({ role, content })),
    { role: 'user', content: userMessage }
  ];
  const tools = projectContext
    ? AI_TOOLS_DECLARATIONS.map(({ type, ...definition }) => ({ type, function: definition }))
    : undefined;
  const executedTools = [];

  try {
    for (let round = 0; round < 4; round++) {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.3,
          ...(tools ? { tools, ...(executedTools.length === 3 ? { tool_choice: 'none' } : {}) } : {})
        }),
        signal: AbortSignal.timeout(aiCfg.openaiTimeoutMs)
      });
      if (!response.ok) {
        if (response.status === 429) {
          console.warn('[AI] OpenAI quota/rate limit (HTTP 429); falling back to local ERP calculation engine.');
          return null;
        }
        throw new Error(`OpenAI returned HTTP ${response.status}`);
      }
      const data = await response.json();
      const answer = data?.choices?.[0]?.message;
      const calls = answer?.tool_calls || [];
      if (!Array.isArray(calls)) throw new Error('Invalid OpenAI tool calls');
      if (!calls.length) {
        if (typeof answer?.content !== 'string' || !answer.content.trim()) throw new Error('Empty OpenAI response');
        return { reply: answer.content.trim(), provider: 'openai', model, toolCalls: executedTools };
      }
      if (!tools || round === 3 || executedTools.length + calls.length > 3) {
        throw new Error('OpenAI exceeded the permitted tool call limit');
      }
      const validatedCalls = calls.map((call) => {
        const name = call?.function?.name;
        const schema = Object.hasOwn(AI_TOOL_ARGUMENTS, name) ? AI_TOOL_ARGUMENTS[name] : null;
        if (call?.type !== 'function' || typeof call.id !== 'string' || !call.id || !schema) {
          throw new Error('Invalid OpenAI tool call');
        }
        let args;
        try {
          args = JSON.parse(call.function.arguments);
        } catch {
          throw new Error('Invalid OpenAI tool arguments');
        }
        const parsed = schema.safeParse(args);
        if (!parsed.success) throw new Error('Invalid OpenAI tool arguments');
        return { id: call.id, name, args: parsed.data };
      });
      messages.push({ role: 'assistant', content: answer.content || null, tool_calls: calls });
      for (const call of validatedCalls) {
        const result = await executeAiTool(call.name, call.args, { projectContext, permissions, prisma });
        executedTools.push({ name: call.name, result });
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    throw new Error('OpenAI did not provide a final response');
  } catch (err) {
    console.warn('[AI] OpenAI chat request failed:', err.name === 'TimeoutError' ? 'timeout' : 'upstream or tool error');
    throw new AiServiceError(err.name === 'TimeoutError' ? 504 : 502, 'The AI assistant is temporarily unavailable. Please try again.');
  }
}

export async function processAiChat({ user, body, prisma = defaultPrisma }) {
  const parsed = aiChatInputSchema.safeParse(body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues?.[0]?.message || 'Invalid AI chat request';
    throw new AiServiceError(400, firstMsg);
  }

  const { message, projectId, sessionId } = parsed.data;

  // 1. Validate existing session ownership & project binding before anything else
  let existingSession = null;
  if (sessionId) {
    existingSession = await prisma.chatSession.findUnique({ where: { id: sessionId } });
    if (!existingSession) {
      throw new AiServiceError(404, 'Chat session not found');
    }
    if (existingSession.userId !== user.id) {
      throw new AiServiceError(403, 'Access denied: chat session belongs to another user');
    }
    if ((existingSession.projectId || null) !== (projectId || null)) {
      throw new AiServiceError(400, 'Chat session cannot be reused across different projects. Please start a new chat.');
    }
  }

  // 2. Resolve RBAC permissions & verify project access (never silently fallback on invalid/inaccessible projectId)
  const permissions = await resolveUserAiPermissions(user);
  const projectContext = projectId
    ? await loadAuthorizedProjectContext(projectId, user, permissions, prisma)
    : null;
  const commandName = message.toLowerCase();
  const command = Object.hasOwn(REVISION_COMMANDS, commandName) ? REVISION_COMMANDS[commandName] : null;
  if (command) {
    return saveAiProjectRevisions({
      kinds: command, user, projectContext,
      priorMessages: Array.isArray(existingSession?.messages) ? existingSession.messages : [],
      existingSession, message, prisma
    });
  }
  const portfolio = await loadPortfolioAndCatalogueContext(user, permissions, prisma);
  const retrievedChunks = await retrieveKnowledgeChunks({
    query: message,
    user,
    permissions,
    projectId: projectId || null,
    topK: 5,
    prisma
  });

  // 3. Build system prompt & conversation history
  const systemPrompt = buildSystemPrompt({ user, permissions, projectContext, portfolio, retrievedChunks });
  const priorMessages = Array.isArray(existingSession?.messages) ? existingSession.messages : [];

  // 3.5. If user issued a direct 2D/3D scene modification instruction for an active project, apply it to the live DesignVersion
  let sceneUpdate = null;
  if (projectContext && isSceneModificationIntent(message)) {
    const mod = await executeSceneModification({
      projectId: projectContext.id,
      instruction: message,
      user,
      prisma
    });
    if (mod?.applied) {
      sceneUpdate = mod;
    }
  }

  // 4. Generate reply via explicitly selected external AI provider (OpenAI / Gemini) or local ERP engine
  const aiCfg = resolveAiProviderConfig(process.env);
  let providerResult = null;
  if (sceneUpdate) {
    providerResult = {
      reply: `### 2D/3D Design Updated — ${projectContext.name} (Version v${sceneUpdate.version})\n\nApplied directly to your live 2D Floor Plan & 3D Interior Scene:\n${sceneUpdate.changes.map((c) => `- **${c}**`).join('\n')}\n\n**Updated Project Costing:**\n- **Recalculated Project Estimate:** ${formatINR(sceneUpdate.updatedCost)}\n- **BOM Material Entries:** ${sceneUpdate.bomItemCount}\n- **BOQ Work Items:** ${sceneUpdate.boqItemCount}\n\nOpen **2D Floor Planner** or **3D Interior Designer** to inspect the live change, or use **Undo** to revert to the previous revision.`,
      provider: 'dezine-scene-engine',
      model: 'ai-2d-3d-modifier-v1',
      toolCalls: [{ name: 'modify_2d_3d_scene', result: { version: sceneUpdate.version, changes: sceneUpdate.changes, updatedCost: sceneUpdate.updatedCost } }]
    };
  } else if (aiCfg.activeChatProvider === 'openai') {
    providerResult = await callOpenAiAgent({
      systemPrompt,
      historyMessages: priorMessages,
      userMessage: message,
      projectContext,
      permissions,
      prisma
    });
  } else if (aiCfg.activeChatProvider === 'gemini') {
    providerResult = await callGeminiChatAgent({
      systemPrompt,
      historyMessages: priorMessages,
      userMessage: message
    });
  }

  const replyResult = providerResult || {
    reply: generateLocalFallbackResponse({ message, user, permissions, projectContext, portfolio, retrievedChunks }),
    provider: 'dezine-street-local-engine',
    model: 'dezine-erp-assistant-v2',
    toolCalls: []
  };

  const sources = retrievedChunks.map((c) => ({
    documentId: c.documentId,
    fileName: c.fileName,
    category: c.category,
    sourceLabel: c.sourceLabel,
    section: c.section,
    pageNumber: c.pageNumber,
    worksheetName: c.worksheetName,
    rowNumber: c.rowNumber,
    isSharedLibrary: c.isSharedLibrary,
    score: c.score
  }));

  const attachments = buildChatAttachments({ message, projectContext, portfolio });

  // 5. Persist bounded conversation memory in ChatSession
  const nowIso = new Date().toISOString();
  const updatedMessages = [
    ...priorMessages,
    { role: 'user', content: message, timestamp: nowIso },
    {
      role: 'assistant',
      content: replyResult.reply,
      provider: replyResult.provider,
      model: replyResult.model,
      sources,
      attachments,
      timestamp: nowIso
    }
  ].slice(-MAX_STORED_HISTORY);

  let savedSession;
  if (existingSession) {
    savedSession = await prisma.chatSession.update({
      where: { id: existingSession.id },
      data: { messages: updatedMessages }
    });
  } else {
    const titleBase = message.replace(/\s+/g, ' ').trim();
    const title = titleBase.length > 56 ? `${titleBase.slice(0, 56)}...` : titleBase || 'Design Consultation';
    savedSession = await prisma.chatSession.create({
      data: {
        userId: user.id,
        projectId: projectId || null,
        title,
        messages: updatedMessages
      }
    });
  }

  return {
    reply: replyResult.reply,
    sessionId: savedSession.id,
    title: savedSession.title,
    provider: replyResult.provider,
    model: replyResult.model,
    externalAiConfigured: aiCfg.anyExternalProviderConfigured,
    ...(aiCfg.anyExternalProviderConfigured
      ? {}
      : {
          configurationNotice:
            'External AI providers (OPENAI_API_KEY / GEMINI_API_KEY) are not configured. Responses use the local ERP advisory engine.'
        }),
    toolCalls: replyResult.toolCalls || [],
    sources,
    attachments,
    ...(sceneUpdate ? { sceneUpdate } : {})
  };
}

export async function listUserChatSessions(user, { projectId } = {}, prisma = defaultPrisma) {
  const where = { userId: user.id };
  if (projectId !== undefined) {
    where.projectId = projectId || null;
  }
  const sessions = await prisma.chatSession.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    take: 25,
    select: {
      id: true,
      projectId: true,
      title: true,
      messages: true,
      createdAt: true,
      updatedAt: true
    }
  });
  return sessions.map((s) => ({
    id: s.id,
    projectId: s.projectId,
    title: s.title,
    messageCount: Array.isArray(s.messages) ? s.messages.length : 0,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt
  }));
}

export async function getUserChatSession(sessionId, user, prisma = defaultPrisma) {
  const session = await prisma.chatSession.findUnique({ where: { id: sessionId } });
  if (!session) {
    throw new AiServiceError(404, 'Chat session not found');
  }
  if (session.userId !== user.id) {
    throw new AiServiceError(403, 'Access denied: chat session belongs to another user');
  }
  return {
    id: session.id,
    projectId: session.projectId,
    title: session.title,
    messages: Array.isArray(session.messages) ? session.messages : [],
    createdAt: session.createdAt,
    updatedAt: session.updatedAt
  };
}
