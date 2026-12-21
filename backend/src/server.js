import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { auth, JWT_SECRET, recordAudit, accessibleProject, issueAuthToken, requirePermission, loadUserPermissionsPayload } from './middleware/auth.js';
import {
  createRateLimiter,
  validateUploadPayload,
  hashResetToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature
} from './middleware/security.js';
import { STAFF_ROLES, isCustomerRole, makeDocNumber } from './utils/roles.js';
import { normalizeEmail, normalizePhone, normalizeText, getIdempotentResult, setIdempotentResult } from './utils/normalize.js';
import { seedRbacIfEmpty, checkUserPermission, buildProjectScopeWhere, buildLeadScopeWhere } from './services/rbacService.js';
import crmRoutes from './routes/crmRoutes.js';
import metaRoutes from './routes/metaRoutes.js';
import rbacRoutes from './routes/rbacRoutes.js';
import workOrderRoutes from './routes/workOrderRoutes.js';
import partnerRoutes from './routes/partnerRoutes.js';
import labourRoutes from './routes/labourRoutes.js';
import executionRoutes from './routes/executionRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import financeReportRoutes from './routes/financeReportRoutes.js';
import engineeringRoutes from './routes/engineeringRoutes.js';
import importRoutes from './routes/importRoutes.js';
import floorPlanRoutes from './routes/floorPlanRoutes.js';
import designRoutes from './routes/designRoutes.js';
import { generateProjectEstimation } from './services/estimationEngine.js';
import {
  processAiChat,
  listUserChatSessions,
  getUserChatSession,
  resolveUserAiPermissions,
  AiServiceError
} from './services/aiAgentService.js';
import {
  uploadKnowledgeDocument,
  processKnowledgeDocument,
  confirmDocumentProjectAssociation,
  listKnowledgeDocuments,
  getKnowledgeDocumentForUser,
  deleteKnowledgeDocument,
  reindexKnowledgeDocuments
} from './services/documentIngestionService.js';
import { analyseFloorPlan } from './services/floorPlanAnalysisService.js';
import { retrieveKnowledgeChunks } from './services/knowledgeRetrievalService.js';
import { seedIfEmpty } from '../prisma/seed.js';
import { assertValidEnvironment, getPublicEnvSummary, isEmailDeliveryConfigured } from './config/env.js';
import { runAdminBootstrap } from './services/adminBootstrapService.js';

const envConfig = assertValidEnvironment(process.env);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.join(__dirname, '..', 'uploads');
const privateUploadsDir = path.join(__dirname, '..', 'private_uploads');
const frontendDistDir = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (!fs.existsSync(privateUploadsDir)) fs.mkdirSync(privateUploadsDir, { recursive: true });

let APP_VERSION = '1.0.0';
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
  if (pkg?.version) APP_VERSION = pkg.version;
} catch {
  // fallback version
}

const app = express();
const prisma = new PrismaClient();
const isProd = envConfig.isProd;
const DEV_SANDBOX_PAYMENT_SECRET = 'test_sandbox_hmac_secret_12345';
const DEV_SANDBOX_WEBHOOK_SECRET = 'test_rzp_webhook_secret_12345';

app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: isProd ? {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'", 'https://generativelanguage.googleapis.com', 'https://api.razorpay.com'],
      objectSrc: ["'none'"],
      frameAncestors: ["'self'"]
    }
  } : false,
  crossOriginResourcePolicy: { policy: 'same-origin' }
}));

const allowedOrigins = envConfig.allowedOrigins;

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true); // Same-origin or server-to-server requests
    if (!isProd) return callback(null, true);
    const normalizedOrigin = origin.replace(/\/+$/, '');
    if (
      allowedOrigins.includes(normalizedOrigin) ||
      (process.env.RENDER_EXTERNAL_URL && normalizedOrigin === process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, ''))
    ) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true
}));

app.use(express.json({
  limit: '15mb',
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(morgan(isProd ? 'combined' : 'dev'));
// Security: private document uploads are NO LONGER exposed via unauthenticated public static /uploads.

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.LOGIN_RATE_LIMIT_MAX || (isProd ? 25 : 250)),
  keyPrefix: 'auth_login',
  message: 'Too many login attempts. Please wait 15 minutes before trying again.'
});
const resetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RESET_RATE_LIMIT_MAX || 8),
  keyPrefix: 'auth_reset',
  message: 'Too many password reset attempts. Please try again later.'
});
const publicEnquiryLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.ENQUIRY_RATE_LIMIT_MAX || 30),
  keyPrefix: 'pub_enq',
  message: 'Too many enquiries submitted. Please try again shortly.'
});
const aiChatLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: Number(process.env.AI_RATE_LIMIT_MAX || 25),
  keyPrefix: 'ai_chat',
  keyGenerator: (req) => req.user?.id || req.ip || 'unknown',
  message: 'Too many AI assistant requests. Please wait a minute before trying again.'
});

const safeUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  roleId: u.roleId,
  companyId: u.companyId || 'default',
  teamId: u.teamId || null,
  department: u.department || null,
  assignedLocation: u.assignedLocation || null,
  phone: u.phone,
  city: u.city,
  company: u.company,
  status: u.status
});

// ── HEALTH & PUBLIC WEBSITE ENDPOINTS ──────────────────────────────────────────
async function handleHealthCheck(_req, res) {
  let dbConnected = false;
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  const envSummary = getPublicEnvSummary(process.env);
  const status = dbConnected ? 'ok' : 'error';
  const httpCode = dbConnected ? 200 : 503;

  return res.status(httpCode).json({
    status,
    service: 'aura-interiors-api',
    version: APP_VERSION,
    database: {
      connected: dbConnected,
      provider: envSummary.databaseProvider
    },
    environment: {
      nodeEnv: envSummary.nodeEnv,
      jwtConfigured: envSummary.jwtConfigured,
      metaIntegrationEnabled: envSummary.metaIntegrationEnabled,
      metaEncryptionConfigured: envSummary.metaEncryptionConfigured,
      demoSeedEnabled: envSummary.demoSeedEnabled,
      corsOriginsConfigured: envSummary.corsOriginsConfigured
    },
    ai: envSummary.ai,
    timestamp: new Date().toISOString()
  });
}

app.get('/health', handleHealthCheck);
app.get('/api/health', handleHealthCheck);

app.post('/api/public/enquiries', publicEnquiryLimiter, async (req, res) => {
  const preCleaned = {
    ...req.body,
    name: typeof req.body?.name === 'string' ? req.body.name.trim() : req.body?.name,
    email: typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : req.body?.email,
    phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : req.body?.phone
  };
  const schema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().optional(),
    city: z.string().optional(),
    propertyType: z.string().optional(),
    areaSqft: z.coerce.number().nonnegative().optional(),
    budget: z.coerce.number().nonnegative().optional(),
    notes: z.string().optional()
  });
  const parsed = schema.safeParse(preCleaned);
  if (!parsed.success) return res.status(400).json({ message: 'Please enter a valid name and email address.' });

  const emailNorm = normalizeEmail(parsed.data.email);
  const phoneNorm = normalizePhone(parsed.data.phone);
  const idemKey = `pub-enq:${emailNorm}:${phoneNorm}:${normalizeText(parsed.data.propertyType)}`;
  const cached = getIdempotentResult(idemKey);
  if (cached) return res.status(cached.status).json(cached.body);

  // Check if an identical open enquiry already exists within last 24h
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const existingOpen = await prisma.lead.findFirst({
    where: {
      createdAt: { gte: since },
      stage: { notIn: ['LOST', 'CONVERTED'] },
      OR: [
        { email: emailNorm },
        ...(phoneNorm.length >= 7 ? [{ normalizedPhone: phoneNorm }] : [])
      ]
    },
    orderBy: { createdAt: 'desc' }
  });

  if (existingOpen) {
    await prisma.leadActivity.create({
      data: {
        leadId: existingOpen.id,
        activityType: 'FOLLOW_UP',
        subject: 'Repeat Website Consultation Enquiry',
        notes: parsed.data.notes || `Client re-submitted enquiry for ${parsed.data.propertyType || existingOpen.propertyType}`,
        status: 'PENDING'
      }
    });
    const resp = { lead: existingOpen, message: 'Thank you! Your enquiry is already registered and updated for our design team.' };
    setIdempotentResult(idemKey, 200, resp);
    return res.status(200).json(resp);
  }

  const lead = await prisma.lead.create({
    data: {
      ...parsed.data,
      email: emailNorm,
      normalizedPhone: phoneNorm || null,
      source: 'Public Website',
      stage: 'NEW'
    }
  });

  // Notify admins
  const admins = await prisma.user.findMany({ where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] } } });
  if (admins.length) {
    await prisma.notification.createMany({
      data: admins.map((a) => ({
        userId: a.id,
        title: 'New Website Enquiry',
        message: `${lead.name} (${lead.propertyType}, ${lead.city || 'India'}) requested a design consultation.`,
        type: 'CRM'
      }))
    });
  }

  res.status(201).json({ message: 'Thank you! Our senior design consultant will contact you shortly.', lead });
});

app.get('/api/public/packages', async (_req, res) => {
  const setting = await prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } });
  res.json(setting?.value || {});
});

// ── AUTHENTICATION & ACCOUNT PROFILE ───────────────────────────────────────────
app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const rawIdentifier =
    typeof req.body?.email === 'string'
      ? req.body.email.trim()
      : typeof req.body?.employeeId === 'string'
        ? req.body.employeeId.trim()
        : '';

  const schema = z.object({
    identifier: z.string().min(1, 'Email or Employee ID is required'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    portal: z.enum(['customer', 'admin']).optional(),
    rememberMe: z.boolean().optional()
  });

  const parsed = schema.safeParse({
    identifier: rawIdentifier,
    password: typeof req.body?.password === 'string' ? req.body.password : '',
    portal: req.body?.portal,
    rememberMe: req.body?.rememberMe
  });
  if (!parsed.success) {
    return res.status(400).json({ message: 'Enter a valid email or employee ID and password (minimum 8 characters)' });
  }

  const identifier = parsed.data.identifier;
  const looksLikeEmail = identifier.includes('@');
  if (looksLikeEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) {
    return res.status(400).json({ message: 'Enter a valid email address and password (minimum 8 characters)' });
  }
  if (!looksLikeEmail && parsed.data.portal === 'customer') {
    return res.status(400).json({ message: 'Enter a valid email address and password (minimum 8 characters)' });
  }

  try {
    const user = looksLikeEmail
      ? await prisma.user.findUnique({ where: { email: identifier.toLowerCase() } })
      : await prisma.user.findFirst({
          where: {
            OR: [
              { employeeCode: identifier },
              { employeeCode: identifier.toUpperCase() }
            ]
          }
        });

    if (!user || !user.passwordHash || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return res.status(401).json({ message: 'Incorrect email or password' });
    }
    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ message: 'Account has been deactivated or suspended. Contact studio administrator.' });
    }

    // Enforce strict portal isolation when portal is specified
    if (parsed.data.portal === 'customer' && !isCustomerRole(user.role)) {
      return res.status(403).json({ message: 'Staff and administrator accounts must sign in via /admin/login.' });
    }
    if (parsed.data.portal === 'admin' && isCustomerRole(user.role)) {
      return res.status(403).json({ message: 'Customer accounts must sign in via the Customer Portal (/login).' });
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const token = issueAuthToken(user, Boolean(parsed.data.rememberMe));
    const permissions = await loadUserPermissionsPayload(user);
    await recordAudit(user.id, 'USER_LOGIN', 'User', user.id, `${user.role} signed in (${parsed.data.portal || 'direct'})`);
    return res.json({ token, user: safeUser(user), permissions });
  } catch (err) {
    console.error('[auth] Login service error:', isProd ? err.message : err);
    return res.status(503).json({ message: 'Authentication service is temporarily unavailable. Please try again shortly.' });
  }
});

app.post('/api/auth/logout', auth(), async (req, res) => {
  await prisma.$transaction([
    prisma.user.update({ where: { id: req.user.id }, data: { tokenVersion: { increment: 1 } } }),
    prisma.userSession.updateMany({ where: { userId: req.user.id, sessionStatus: 'ACTIVE' }, data: { sessionStatus: 'REVOKED' } })
  ]);
  await recordAudit(req.user.id, 'USER_LOGOUT', 'User', req.user.id, 'Server-side session revoked on logout');
  res.json({ message: 'Signed out cleanly.' });
});

app.post('/api/auth/forgot-password', resetLimiter, async (req, res) => {
  const normalizedEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const parsed = z.object({ email: z.string().email() }).safeParse({ email: normalizedEmail });
  if (!parsed.success) return res.status(400).json({ message: 'Enter a valid email address.' });

  if (isProd && !isEmailDeliveryConfigured(process.env)) {
    return res.status(503).json({
      message: 'Password reset email delivery is not configured on this server. Contact your studio administrator.'
    });
  }

  const genericMsg = 'If an account matches that email, password reset instructions have been issued.';
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user) {
    return res.json({ message: genericMsg });
  }
  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashResetToken(rawToken);
  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken: tokenHash, resetTokenExpires: new Date(Date.now() + 30 * 60 * 1000) }
  });
  await recordAudit(user.id, 'PASSWORD_RESET_REQUESTED', 'User', user.id, 'Issued hashed one-time password reset token');
  res.json({
    message: genericMsg,
    ...(!isProd && process.env.RETURN_DEV_RESET_TOKEN !== 'false' ? { devResetToken: rawToken } : {})
  });
});

app.post('/api/auth/reset-password', resetLimiter, async (req, res) => {
  const normalizedBody = {
    email: typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '',
    token: req.body?.token || req.body?.resetToken,
    newPassword: req.body?.newPassword
  };
  const parsed = z.object({
    email: z.string().email(),
    token: z.string().min(8),
    newPassword: z.string().min(8)
  }).safeParse(normalizedBody);
  if (!parsed.success) return res.status(400).json({ message: 'Email, reset token, and new password (min 8 chars) are required.' });

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  const providedHash = hashResetToken(parsed.data.token.trim());
  if (!user || !user.resetToken || user.resetToken !== providedHash || !user.resetTokenExpires || user.resetTokenExpires < new Date()) {
    return res.status(400).json({ message: 'Invalid or expired password reset token.' });
  }
  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, resetToken: null, resetTokenExpires: null, tokenVersion: { increment: 1 } }
    }),
    prisma.userSession.updateMany({ where: { userId: user.id, sessionStatus: 'ACTIVE' }, data: { sessionStatus: 'REVOKED' } })
  ]);
  await recordAudit(user.id, 'PASSWORD_RESET_COMPLETED', 'User', user.id, 'Password updated and old sessions revoked');
  res.json({ message: 'Password has been reset successfully. You can now sign in.' });
});

app.put('/api/auth/password', auth(), async (req, res) => {
  const parsed = z.object({ currentPassword: z.string().min(8), newPassword: z.string().min(8) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Current and new passwords (min 8 chars) required.' });
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) {
    return res.status(401).json({ message: 'Current password is incorrect.' });
  }
  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash, tokenVersion: { increment: 1 } } }),
    prisma.userSession.updateMany({ where: { userId: user.id, sessionStatus: 'ACTIVE' }, data: { sessionStatus: 'REVOKED' } })
  ]);
  await recordAudit(user.id, 'PASSWORD_CHANGED', 'User', user.id, 'User changed password and rotated tokenVersion');
  res.json({ message: 'Password updated successfully. Please sign in with your new password.', requireRelogin: true });
});

app.post('/api/auth/register', async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    password: z.string().min(8),
    phone: z.string().optional(),
    city: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Valid name, email and password (min 8 chars) required.' });

  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (existing) return res.status(400).json({ message: 'An account with this email already exists.' });

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      phone: parsed.data.phone,
      city: parsed.data.city || 'Bengaluru',
      passwordHash,
      role: 'CUSTOMER'
    }
  });

  const token = issueAuthToken(user, false);
  const permissions = await loadUserPermissionsPayload(user);
  await recordAudit(user.id, 'CUSTOMER_REGISTERED', 'User', user.id, 'Self-registered via Customer Portal');
  res.status(201).json({ token, user: safeUser(user), permissions });
});

app.get('/api/auth/me', auth(), async (req, res) => {
  const permissions = await loadUserPermissionsPayload(req.user);
  res.json({ user: req.user, permissions, modules: Object.keys(permissions) });
});

app.put('/api/auth/profile', auth(), async (req, res) => {
  const schema = z.object({ name: z.string().min(2).optional(), phone: z.string().optional(), city: z.string().optional() });
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid profile details' });
  const updated = await prisma.user.update({ where: { id: req.user.id }, data: p.data });
  res.json({ user: safeUser(updated) });
});

// ── DASHBOARD & REAL-TIME DATABASE ANALYTICS ───────────────────────────────────
app.get('/api/dashboard', auth(), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const isCustomer = isCustomerRole(req.user.role);
  const range = String(req.query.range || 'all').toLowerCase();
  const fromParam = req.query.from ? new Date(String(req.query.from)) : null;
  const toParam = req.query.to ? new Date(String(req.query.to)) : null;

  let dateStart = null;
  let dateEnd = null;
  const now = new Date();
  if (fromParam && !Number.isNaN(fromParam.getTime())) {
    dateStart = new Date(fromParam);
    dateStart.setHours(0, 0, 0, 0);
  } else if (range === '7d') {
    dateStart = new Date(now.getTime() - 7 * 86400000);
  } else if (range === '30d') {
    dateStart = new Date(now.getTime() - 30 * 86400000);
  } else if (range === '90d') {
    dateStart = new Date(now.getTime() - 90 * 86400000);
  } else if (range === '1y') {
    dateStart = new Date(now.getTime() - 365 * 86400000);
  }
  if (toParam && !Number.isNaN(toParam.getTime())) {
    dateEnd = new Date(toParam);
    dateEnd.setHours(23, 59, 59, 999);
  }

  const inDateRange = (dt) => {
    if (!dateStart && !dateEnd) return true;
    if (!dt) return false;
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) return false;
    if (dateStart && d < dateStart) return false;
    if (dateEnd && d > dateEnd) return false;
    return true;
  };

  const [projPerm, propPerm, custPerm, leadPerm, invPerm, expPerm, auditPerm] = await Promise.all([
    checkUserPermission(req.user, 'projects', 'VIEW'),
    checkUserPermission(req.user, 'properties', 'VIEW'),
    checkUserPermission(req.user, 'customers', 'VIEW'),
    checkUserPermission(req.user, 'leads', 'VIEW'),
    checkUserPermission(req.user, 'invoices', 'VIEW'),
    checkUserPermission(req.user, 'expenses', 'VIEW'),
    checkUserPermission(req.user, 'settings', 'VIEW')
  ]);

  const projWhere = isCustomer
    ? { customerId: req.user.id }
    : projPerm.allowed
      ? buildProjectScopeWhere(req.user, projPerm.scope)
      : { id: '__none__' };

  const propWhere = isCustomer
    ? { customerId: req.user.id }
    : propPerm.allowed
      ? (propPerm.scope === 'COMPANY' || propPerm.scope === 'GLOBAL'
          ? {}
          : { projects: { some: buildProjectScopeWhere(req.user, propPerm.scope) } })
      : { id: '__none__' };

  const [
    allProjects,
    allProperties,
    allCustomers,
    allLeads,
    materials,
    allProposals,
    allInvoices,
    allExpenses,
    allPurchaseOrders,
    allWorkOrders,
    allMaterialIssues,
    allVendorPayments,
    allLabourPayments,
    auditLogs
  ] = await Promise.all([
    projPerm.allowed || isCustomer
      ? prisma.project.findMany({
          where: projWhere,
          include: {
            customer: { select: { id: true, name: true, email: true, phone: true } },
            assignedDesigner: { select: { id: true, name: true } },
            assignedPm: { select: { id: true, name: true } },
            rooms: true,
            proposals: { orderBy: { version: 'desc' } },
            invoices: invPerm.allowed || isCustomer ? true : false,
            tasks: true
          },
          orderBy: { updatedAt: 'desc' }
        })
      : Promise.resolve([]),
    propPerm.allowed || isCustomer
      ? prisma.property.findMany({ where: propWhere, orderBy: { createdAt: 'desc' } })
      : Promise.resolve([]),
    isCustomer
      ? prisma.user.findMany({ where: { id: req.user.id }, select: { id: true, createdAt: true } })
      : custPerm.allowed
        ? prisma.user.findMany({ where: { role: { in: ['CUSTOMER', 'CLIENT'] }, companyId: req.user.companyId || 'default' }, select: { id: true, createdAt: true } })
        : Promise.resolve([]),
    !isCustomer && leadPerm.allowed
      ? prisma.lead.findMany({ where: buildLeadScopeWhere(req.user, leadPerm.scope), select: { id: true, stage: true, budget: true, source: true, createdAt: true } })
      : Promise.resolve([]),
    prisma.material.findMany({ where: { companyId: req.user.companyId || 'default' } }),
    projPerm.allowed || isCustomer
      ? prisma.proposal.findMany({ where: { project: projWhere } })
      : Promise.resolve([]),
    invPerm.allowed || isCustomer
      ? prisma.invoice.findMany({ where: isCustomer ? { project: { customerId: req.user.id } } : { project: projWhere } })
      : Promise.resolve([]),
    !isCustomer && expPerm.allowed
      ? prisma.expense.findMany({ where: { project: projWhere } })
      : Promise.resolve([]),
    !isCustomer && (expPerm.allowed || projPerm.allowed)
      ? prisma.purchaseOrder.findMany({ where: { project: projWhere } })
      : Promise.resolve([]),
    projPerm.allowed || isCustomer
      ? prisma.workOrder.findMany({ where: { project: projWhere }, select: { id: true, status: true, totalAmount: true, createdAt: true, projectId: true } })
      : Promise.resolve([]),
    !isCustomer && projPerm.allowed
      ? prisma.materialIssue.findMany({ where: { project: projWhere }, include: { material: { select: { name: true, category: true, unit: true, unitPrice: true } } } })
      : Promise.resolve([]),
    !isCustomer && expPerm.allowed
      ? prisma.vendorPayment.findMany({ where: { project: projWhere }, select: { projectId: true, amount: true, createdAt: true } })
      : Promise.resolve([]),
    !isCustomer && expPerm.allowed
      ? prisma.labourPayment.findMany({ select: { projectId: true, netPaid: true, createdAt: true } })
      : Promise.resolve([]),
    !isCustomer && auditPerm.allowed
      ? prisma.auditLog.findMany({ take: 12, orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true, role: true } } } })
      : Promise.resolve([])
  ]);

  const allowedProjectIds = new Set(allProjects.map((p) => p.id));
  const projects = allProjects.filter((p) => inDateRange(p.createdAt));
  const properties = allProperties.filter((p) => inDateRange(p.createdAt));
  const customers = allCustomers.filter((c) => inDateRange(c.createdAt));
  const leads = allLeads.filter((l) => inDateRange(l.createdAt));
  const proposals = allProposals.filter((p) => inDateRange(p.createdAt));
  const invoices = allInvoices.filter((i) => inDateRange(i.createdAt));
  const expenses = allExpenses.filter((e) => inDateRange(e.createdAt));
  const purchaseOrders = allPurchaseOrders.filter((po) => inDateRange(po.createdAt));
  const workOrders = allWorkOrders.filter((wo) => inDateRange(wo.createdAt));
  const materialIssues = allMaterialIssues.filter((mi) => inDateRange(mi.createdAt));
  const vendorPayments = allVendorPayments.filter((vp) => inDateRange(vp.createdAt));
  const labourPayments = allLabourPayments.filter((lp) => (!lp.projectId || allowedProjectIds.has(lp.projectId)) && inDateRange(lp.createdAt));

  const totalBudget = projects.reduce((s, p) => s + (p.budget || 0), 0);
  const amountPaid = invoices.filter((i) => i.status === 'PAID').reduce((s, i) => s + i.totalAmount, 0);
  const outstandingAmount = invoices.filter((i) => i.status !== 'PAID').reduce((s, i) => s + i.totalAmount, 0);
  const totalInvoiced = invoices.reduce((s, i) => s + i.totalAmount, 0);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0) + purchaseOrders.filter((po) => po.status === 'RECEIVED').reduce((s, po) => s + po.totalAmount, 0);

  const pendingProposals = proposals.filter((p) => ['SENT', 'DRAFT', 'IN_REVISION'].includes(p.status)).length;
  const approvedProposals = proposals.filter((p) => ['APPROVED', 'ACCEPTED'].includes(p.status)).length;
  const proposalConversionRate = proposals.length ? Math.round((approvedProposals / proposals.length) * 100) : 0;
  const wonLeads = leads.filter((l) => ['WON', 'CONVERTED'].includes(l.stage)).length;
  const leadConversionRate = leads.length ? Math.round((wonLeads / leads.length) * 100) : 0;

  const lowStockMaterials = materials.filter((m) => m.stockQty <= m.minStock);

  // 1. Project stage breakdown
  const stageMap = {};
  for (const p of projects) {
    stageMap[p.status] = (stageMap[p.status] || 0) + 1;
  }
  const stageChart = Object.entries(stageMap).map(([stage, count]) => ({ stage: stage.replace(/_/g, ' '), count }));

  // 2. Category inventory value chart
  const catMap = {};
  for (const m of materials) {
    catMap[m.category] = (catMap[m.category] || 0) + Math.round(m.stockQty * m.costPrice);
  }
  const categoryChart = Object.entries(catMap).slice(0, 6).map(([category, value]) => ({ category, value }));

  // 3. Lead Conversion Funnel
  const countLeadStages = (stages) => leads.filter((l) => stages.includes(l.stage)).length;
  const leadFunnelChart = [
    { stage: 'New', count: countLeadStages(['NEW']) },
    { stage: 'Contacted & Visits', count: countLeadStages(['CONTACTED', 'SITE_VISIT', 'SITE_VISIT_SCHEDULED', 'SITE_VISIT_COMPLETED']) },
    { stage: 'Qualified & Quoted', count: countLeadStages(['QUALIFIED', 'QUOTATION_SENT', 'NEGOTIATION']) },
    { stage: 'Won / Converted', count: countLeadStages(['WON', 'CONVERTED']) },
    { stage: 'Lost', count: countLeadStages(['LOST']) }
  ];

  // 4. Monthly Revenue Trends
  const monthKey = (dt) => {
    const d = new Date(dt || Date.now());
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const revMap = {};
  for (const inv of invoices) {
    const mk = monthKey(inv.paidAt || inv.createdAt);
    if (!revMap[mk]) revMap[mk] = { month: mk, collected: 0, outstanding: 0, invoiced: 0 };
    revMap[mk].invoiced += inv.totalAmount || 0;
    if (inv.status === 'PAID') revMap[mk].collected += inv.totalAmount || 0;
    else revMap[mk].outstanding += inv.totalAmount || 0;
  }
  const revenueTrendsChart = Object.values(revMap).sort((a, b) => a.month.localeCompare(b.month));

  // 5. Project Progress Chart
  const projectProgressChart = projects.map((p) => ({
    name: p.name.length > 18 ? `${p.name.slice(0, 18)}…` : p.name,
    progress: p.progressPct || 0,
    status: p.status
  }));

  // 6. Customer Acquisition Chart
  const custMap = {};
  for (const c of customers) {
    const mk = monthKey(c.createdAt);
    custMap[mk] = (custMap[mk] || 0) + 1;
  }
  const customerAcquisitionChart = Object.entries(custMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, customersCount]) => ({ month, customers: customersCount }));

  // 7. Material Consumption Chart
  const matConsumeMap = {};
  for (const mi of materialIssues) {
    const label = mi.material?.name || 'Material';
    if (!matConsumeMap[label]) matConsumeMap[label] = { material: label.slice(0, 18), issued: 0, netConsumed: 0, wastage: 0 };
    matConsumeMap[label].issued += Number(mi.quantity || 0);
    matConsumeMap[label].netConsumed += Math.max(0, Number(mi.quantity || 0) - Number(mi.returnedQty || 0));
    matConsumeMap[label].wastage += Number(mi.wastageQty || 0);
  }
  const materialConsumptionChart = Object.values(matConsumeMap).slice(0, 8);

  // 8. Budget vs Actual Cost Chart
  const budgetVsActualChart = projects.map((p) => {
    const poCost = purchaseOrders.filter((po) => po.projectId === p.id && po.status !== 'CANCELLED').reduce((s, po) => s + (po.totalAmount || 0), 0);
    const eCost = expenses.filter((e) => e.projectId === p.id).reduce((s, e) => s + (e.amount || 0), 0);
    const vCost = vendorPayments.filter((vp) => vp.projectId === p.id).reduce((s, vp) => s + (vp.amount || 0), 0);
    const lCost = labourPayments.filter((lp) => lp.projectId === p.id).reduce((s, lp) => s + (lp.netPaid || 0), 0);
    return {
      name: p.name.length > 18 ? `${p.name.slice(0, 18)}…` : p.name,
      budget: Math.round(p.budget || 0),
      actualCost: Math.round(poCost + eCost + vCost + lCost)
    };
  });

  // 9. Work Order Status Chart
  const woMap = {};
  for (const wo of workOrders) {
    const st = (wo.status || 'DRAFT').replace(/_/g, ' ');
    if (!woMap[st]) woMap[st] = { status: st, count: 0, value: 0 };
    woMap[st].count += 1;
    woMap[st].value += Math.round(wo.totalAmount || 0);
  }
  const workOrderStatusChart = Object.values(woMap);

  res.json({
    filter: {
      range,
      from: dateStart ? dateStart.toISOString() : null,
      to: dateEnd ? dateEnd.toISOString() : null
    },
    metrics: {
      projects: projects.length,
      properties: properties.length,
      activeProjects: projects.filter((p) => !['COMPLETED', 'HANDOVER'].includes(p.status)).length,
      completedProjects: projects.filter((p) => ['COMPLETED', 'HANDOVER'].includes(p.status)).length,
      customers: customers.length,
      leads: leads.length,
      leadConversionRate,
      materials: materials.length,
      lowStockCount: lowStockMaterials.length,
      proposals: proposals.length,
      quotations: proposals.length,
      pendingProposals,
      approvedProposals,
      proposalConversionRate,
      workOrders: workOrders.length,
      activeWorkOrders: workOrders.filter((w) => !['COMPLETED', 'CANCELLED'].includes(w.status)).length,
      completedWorkOrders: workOrders.filter((w) => w.status === 'COMPLETED').length,
      totalBudget,
      amountPaid,
      outstandingAmount,
      totalInvoiced,
      totalExpenses,
      pendingDesignApprovals: await prisma.designVersion.count({ where: { status: { in: ['DRAFT', 'SUBMITTED', 'REVISION_REQUESTED'] } } }),
      generatedBomReports: (await prisma.bOMItem.groupBy({ by: ['projectId', 'revision'] })).length,
      generatedBoqReports: (await prisma.bOQItem.groupBy({ by: ['projectId', 'revision'] })).length,
      labourExpenses: labourPayments.reduce((s, lp) => s + Number(lp.netPaid || 0), 0),
      procurementPendingCount: purchaseOrders.filter((po) => ['DRAFT', 'ISSUED', 'PARTIALLY_RECEIVED'].includes(po.status)).length,
      procurementReceivedCount: purchaseOrders.filter((po) => po.status === 'RECEIVED').length,
      completedProjects: projects.filter((p) => ['COMPLETED', 'HANDOVER'].includes(p.status)).length,
      totalEstimatedValue: totalBudget
    },
    charts: {
      stageChart,
      categoryChart,
      leadFunnelChart,
      revenueTrendsChart,
      projectProgressChart,
      customerAcquisitionChart,
      materialConsumptionChart,
      budgetVsActualChart,
      workOrderStatusChart
    },
    projects,
    properties,
    lowStockMaterials,
    auditLogs
  });
});

// ── CRM & LEADS ────────────────────────────────────────────────────────────────
app.get('/api/leads', auth(STAFF_ROLES), async (_req, res) => {
  res.json(await prisma.lead.findMany({ orderBy: { createdAt: 'desc' } }));
});

app.post('/api/leads', auth(STAFF_ROLES), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().optional(),
    city: z.string().optional(),
    propertyType: z.string().optional(),
    areaSqft: z.coerce.number().nonnegative().optional(),
    budget: z.coerce.number().nonnegative().optional(),
    source: z.string().optional(),
    assignedTo: z.string().optional(),
    followUpDate: z.string().optional(),
    notes: z.string().optional()
  });
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid lead details' });
  const lead = await prisma.lead.create({ data: p.data });
  await recordAudit(req.user.id, 'LEAD_CREATED', 'Lead', lead.id, `Created lead ${lead.name}`);
  res.status(201).json(lead);
});

app.patch('/api/leads/:id', auth(STAFF_ROLES), async (req, res) => {
  const lead = await prisma.lead.update({ where: { id: req.params.id }, data: req.body });
  res.json(lead);
});

app.post('/api/leads/:id/convert', auth(['SUPER_ADMIN', 'ADMIN', 'PROJECT_MANAGER', 'SALES_EXECUTIVE']), async (req, res) => {
  const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
  if (!lead) return res.status(404).json({ message: 'Lead not found' });

  if (lead.stage === 'CONVERTED' || lead.convertedProjectId) {
    return res.status(409).json({
      message: 'This lead has already been converted into a project.',
      projectId: lead.convertedProjectId
    });
  }

  const existingLinked = await prisma.project.findFirst({ where: { leadId: lead.id } });
  if (existingLinked) {
    await prisma.lead.update({
      where: { id: lead.id },
      data: { stage: 'CONVERTED', convertedProjectId: existingLinked.id }
    });
    return res.status(409).json({
      message: 'A project already exists for this lead.',
      projectId: existingLinked.id
    });
  }

  const result = await prisma.$transaction(async (tx) => {
    const emailNorm = normalizeEmail(lead.email);
    let customer = await tx.user.findUnique({ where: { email: emailNorm } });
    if (!customer) {
      const passwordHash = await bcrypt.hash('Password123!', 12);
      customer = await tx.user.create({
        data: { name: lead.name, email: emailNorm, phone: lead.phone, city: lead.city, passwordHash, role: 'CUSTOMER' }
      });
    }
    const property = await tx.property.create({
      data: {
        customerId: customer.id,
        name: `${lead.name} ${lead.propertyType}`,
        propertyType: lead.propertyType,
        address: lead.propertyAddress || null,
        city: lead.city || 'Bengaluru',
        builtUpArea: lead.areaSqft || 1200,
        carpetArea: Math.round((lead.areaSqft || 1200) * 0.8)
      }
    });
    const project = await tx.project.create({
      data: {
        projectNumber: makeDocNumber('INT'),
        name: `${lead.name} — ${lead.propertyType} Interiors`,
        propertyType: lead.propertyType,
        location: lead.city || 'Bengaluru',
        areaSqft: lead.areaSqft || 1200,
        budget: lead.budget || 850000,
        status: 'REQUIREMENT_GATHERING',
        customerId: customer.id,
        leadId: lead.id,
        propertyId: property.id
      }
    });
    const updatedLead = await tx.lead.update({
      where: { id: lead.id },
      data: {
        stage: 'CONVERTED',
        convertedCustomerId: customer.id,
        convertedProjectId: project.id,
        statusUpdatedAt: new Date(),
        statusUpdatedBy: req.user.name
      }
    });
    return { customer: safeUser(customer), property, project, lead: updatedLead };
  });

  await recordAudit(req.user.id, 'LEAD_CONVERTED', 'Lead', lead.id, `Converted ${lead.name} to customer & project ${result.project.projectNumber}`);
  res.json(result);
});

// ── CUSTOMERS & CUSTOMER 360 & USER MANAGEMENT ─────────────────────────────────
app.get('/api/customers', auth(), requirePermission('customers', 'VIEW'), async (req, res) => {
  const companyFilter = req.authScope === 'GLOBAL' ? {} : { companyId: req.user.companyId || 'default' };
  const scopedFilter =
    req.authScope === 'ASSIGNED' || req.authScope === 'OWN'
      ? {
          OR: [
            { assignedSupport: req.user.name },
            { projects: { some: buildProjectScopeWhere(req.user, 'ASSIGNED') } }
          ]
        }
      : {};
  const customers = await prisma.user.findMany({
    where: { role: { in: ['CUSTOMER', 'CLIENT'] }, ...companyFilter, ...scopedFilter },
    select: {
      id: true, name: true, email: true, phone: true, city: true, role: true, status: true, assignedSupport: true, internalNotes: true, createdAt: true,
      projects: { select: { id: true, budget: true, status: true } },
      _count: { select: { projects: true, properties: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  res.json(customers);
});

app.get('/api/customers/:id/360', auth(), requirePermission('customers', 'VIEW'), async (req, res) => {
  const companyFilter = req.authScope === 'GLOBAL' ? {} : { companyId: req.user.companyId || 'default' };
  const customer = await prisma.user.findFirst({
    where: { id: req.params.id, role: { in: ['CUSTOMER', 'CLIENT'] }, ...companyFilter },
    select: {
      id: true, name: true, email: true, phone: true, city: true, status: true, assignedSupport: true, internalNotes: true, createdAt: true, updatedAt: true,
      properties: { orderBy: { createdAt: 'desc' } },
      projects: {
        include: {
          rooms: true,
          designs: { orderBy: { version: 'desc' } },
          proposals: { orderBy: { version: 'desc' } },
          workOrders: { include: { milestones: true }, orderBy: { createdAt: 'desc' } },
          invoices: { orderBy: { createdAt: 'desc' } },
          documents: { orderBy: { createdAt: 'desc' } },
          tasks: true
        },
        orderBy: { createdAt: 'desc' }
      },
      tickets: { orderBy: { updatedAt: 'desc' } },
      auditLogs: { take: 25, orderBy: { createdAt: 'desc' } }
    }
  });
  if (!customer) return res.status(404).json({ message: 'Customer not found' });

  const leads = await prisma.lead.findMany({ where: { email: customer.email }, orderBy: { createdAt: 'desc' } });
  const siteVisits = await prisma.siteVisit.findMany({
    where: {
      OR: [
        { customerId: customer.id },
        ...(leads.length ? [{ leadId: { in: leads.map((l) => l.id) } }] : []),
        ...(customer.projects.length ? [{ projectId: { in: customer.projects.map((p) => p.id) } }] : [])
      ]
    },
    include: { assignedTo: { select: { name: true, role: true } }, project: { select: { name: true, projectNumber: true } } },
    orderBy: { scheduledAt: 'desc' }
  });
  const staff = await prisma.user.findMany({ where: { role: { in: STAFF_ROLES } }, select: { id: true, name: true, role: true } });

  res.json({ customer, leads, siteVisits, staff });
});

app.patch('/api/customers/:id', auth(['SUPER_ADMIN', 'ADMIN', 'PROJECT_MANAGER']), async (req, res) => {
  const allowed = z.object({
    name: z.string().min(2).optional(),
    phone: z.string().optional(),
    city: z.string().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    assignedSupport: z.string().optional(),
    internalNotes: z.string().optional()
  }).safeParse(req.body);
  if (!allowed.success) return res.status(400).json({ message: 'Invalid customer update payload' });

  const updated = await prisma.user.update({
    where: { id: req.params.id },
    data: allowed.data
  });
  await recordAudit(req.user.id, 'CUSTOMER_UPDATED', 'User', updated.id, `Updated Customer 360 profile (${Object.keys(allowed.data).join(', ')})`);
  res.json(safeUser(updated));
});

app.post('/api/customers', auth(['SUPER_ADMIN', 'ADMIN', 'PROJECT_MANAGER']), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().optional(),
    city: z.string().optional(),
    password: z.string().min(8).optional()
  });
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid customer data' });
  const existing = await prisma.user.findUnique({ where: { email: p.data.email.toLowerCase() } });
  if (existing) return res.status(400).json({ message: 'Email already registered' });

  const passwordHash = await bcrypt.hash(p.data.password || 'Password123!', 12);
  const customer = await prisma.user.create({
    data: { name: p.data.name, email: p.data.email.toLowerCase(), phone: p.data.phone, city: p.data.city || 'Bengaluru', passwordHash, role: 'CUSTOMER' }
  });
  await recordAudit(req.user.id, 'CUSTOMER_CREATED', 'User', customer.id, `Created customer ${customer.name}`);
  res.status(201).json(safeUser(customer));
});

app.get('/api/users', auth(['SUPER_ADMIN', 'ADMIN']), async (_req, res) => {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true, phone: true, city: true, role: true, status: true, company: true, createdAt: true },
    orderBy: { createdAt: 'desc' }
  });
  res.json(users);
});

app.post('/api/users', auth(['SUPER_ADMIN', 'ADMIN']), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    role: z.string(),
    phone: z.string().optional(),
    city: z.string().optional(),
    password: z.string().min(8).optional()
  });
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid user details' });
  const existing = await prisma.user.findUnique({ where: { email: p.data.email.toLowerCase() } });
  if (existing) return res.status(400).json({ message: 'Email already exists' });

  const passwordHash = await bcrypt.hash(p.data.password || 'Password123!', 12);
  const user = await prisma.user.create({
    data: { name: p.data.name, email: p.data.email.toLowerCase(), role: p.data.role, phone: p.data.phone, city: p.data.city, passwordHash }
  });
  await recordAudit(req.user.id, 'STAFF_CREATED', 'User', user.id, `Added ${user.role}: ${user.name}`);
  res.status(201).json(safeUser(user));
});

app.patch('/api/users/:id', auth(), requirePermission('user_management', 'EDIT'), async (req, res) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ message: 'User not found' });
  if (req.authScope !== 'GLOBAL' && target.companyId !== (req.user.companyId || 'default')) {
    return res.status(404).json({ message: 'User not found' });
  }
  const { name, phone, city, role, status, department, teamId, assignedLocation } = req.body || {};
  if (role === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ message: 'Only SUPER_ADMIN can assign SUPER_ADMIN role' });
  }
  if (target.id === req.user.id && role && role !== req.user.role) {
    return res.status(403).json({ message: 'Users cannot modify their own role' });
  }
  const shouldBumpToken = Boolean((role && role !== target.role) || (status && status !== 'ACTIVE'));
  const updated = await prisma.user.update({
    where: { id: target.id },
    data: {
      ...(name ? { name: String(name).trim() } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(city !== undefined ? { city } : {}),
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      ...(department !== undefined ? { department } : {}),
      ...(teamId !== undefined ? { teamId } : {}),
      ...(assignedLocation !== undefined ? { assignedLocation } : {}),
      ...(shouldBumpToken ? { tokenVersion: { increment: 1 } } : {})
    }
  });
  res.json(safeUser(updated));
});

// ── PROPERTIES ─────────────────────────────────────────────────────────────────
app.get('/api/properties', auth(), requirePermission('properties', 'VIEW'), async (req, res) => {
  const where = isCustomerRole(req.user.role)
    ? { customerId: req.user.id }
    : (req.authScope === 'GLOBAL' || req.authScope === 'COMPANY')
      ? {}
      : { projects: { some: buildProjectScopeWhere(req.user, req.authScope) } };
  const properties = await prisma.property.findMany({
    where,
    include: { customer: { select: { name: true, email: true } }, _count: { select: { projects: true } } },
    orderBy: { createdAt: 'desc' }
  });
  res.json(properties);
});

app.post('/api/properties', auth(), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    propertyType: z.string().default('Apartment'),
    address: z.string().optional(),
    city: z.string().default('Bengaluru'),
    state: z.string().default('Karnataka'),
    pinCode: z.string().optional(),
    builtUpArea: z.coerce.number().positive(),
    carpetArea: z.coerce.number().nonnegative().optional(),
    floorNumber: z.coerce.number().int().optional(),
    bedrooms: z.coerce.number().int().nonnegative().optional(),
    bathrooms: z.coerce.number().int().nonnegative().optional(),
    hasKitchen: z.boolean().optional(),
    hasBalcony: z.boolean().optional(),
    hasUtility: z.boolean().optional(),
    notes: z.string().optional(),
    customerId: z.string().optional()
  });
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid property details' });

  const customerId = isCustomerRole(req.user.role) ? req.user.id : p.data.customerId;
  if (!customerId) return res.status(400).json({ message: 'Customer selection required' });

  const property = await prisma.property.create({
    data: { ...p.data, carpetArea: p.data.carpetArea || Math.round(p.data.builtUpArea * 0.8), customerId }
  });
  await recordAudit(req.user.id, 'PROPERTY_ADDED', 'Property', property.id, property.name);
  res.status(201).json(property);
});

app.put('/api/properties/:id', auth(), async (req, res) => {
  const existing = await prisma.property.findUnique({ where: { id: req.params.id } });
  if (!existing || (isCustomerRole(req.user.role) && existing.customerId !== req.user.id)) {
    return res.status(404).json({ message: 'Property not found' });
  }
  const p = z.object({
    name: z.string().min(2).optional(),
    propertyType: z.string().optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    pinCode: z.string().optional(),
    builtUpArea: z.coerce.number().positive().optional(),
    carpetArea: z.coerce.number().nonnegative().optional(),
    bedrooms: z.coerce.number().int().nonnegative().optional(),
    bathrooms: z.coerce.number().int().nonnegative().optional(),
    notes: z.string().optional()
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid property update' });

  const updated = await prisma.property.update({ where: { id: existing.id }, data: p.data });
  await recordAudit(req.user.id, 'PROPERTY_UPDATED', 'Property', updated.id, updated.name);
  res.json(updated);
});

app.delete('/api/properties/:id', auth(), async (req, res) => {
  const existing = await prisma.property.findUnique({ where: { id: req.params.id }, include: { _count: { select: { projects: true } } } });
  if (!existing || (isCustomerRole(req.user.role) && existing.customerId !== req.user.id)) {
    return res.status(404).json({ message: 'Property not found' });
  }
  if (existing._count.projects > 0) {
    return res.status(409).json({ message: 'Cannot delete a property linked to active projects.' });
  }
  await prisma.property.delete({ where: { id: existing.id } });
  await recordAudit(req.user.id, 'PROPERTY_DELETED', 'Property', existing.id, existing.name);
  res.json({ message: 'Property deleted successfully.' });
});

// ── PROJECTS & REQUIREMENT WIZARD ──────────────────────────────────────────────
app.get('/api/projects', auth(), requirePermission('projects', 'VIEW'), async (req, res) => {
  const { search, status } = req.query;
  const scopeWhere = buildProjectScopeWhere(req.user, req.authScope);
  const where = {
    ...scopeWhere,
    ...(status && status !== 'ALL' ? { status: String(status) } : {})
  };
  let projects = await prisma.project.findMany({
    where,
    include: {
      customer: { select: { id: true, name: true, email: true } },
      property: true,
      rooms: true,
      proposals: { orderBy: { version: 'desc' } }
    },
    orderBy: { createdAt: 'desc' }
  });
  if (search) {
    const q = normalizeText(search);
    projects = projects.filter(
      (p) =>
        normalizeText(p.name).includes(q) ||
        normalizeText(p.projectNumber).includes(q) ||
        normalizeText(p.location).includes(q) ||
        normalizeText(p.status).includes(q) ||
        normalizeText(p.customer?.name).includes(q)
    );
  }
  res.json(projects);
});

app.post('/api/projects', auth(), async (req, res) => {
  const preCleaned = {
    ...req.body,
    name: typeof req.body?.name === 'string' ? req.body.name.trim() : req.body?.name,
    location: typeof req.body?.location === 'string' ? req.body.location.trim() : req.body?.location
  };
  const schema = z.object({
    name: z.string().min(2),
    propertyType: z.string().default('Apartment'),
    location: z.string().optional(),
    areaSqft: z.coerce.number().nonnegative().optional(),
    budget: z.coerce.number().nonnegative().optional(),
    designStyle: z.string().optional(),
    packageTier: z.string().optional(),
    propertyId: z.string().optional(),
    customerId: z.string().optional(),
    leadId: z.string().optional(),
    allowDuplicate: z.boolean().optional(),
    rooms: z.array(z.object({
      name: z.string().min(1),
      roomType: z.string().optional(),
      lengthFt: z.coerce.number().positive(),
      widthFt: z.coerce.number().positive(),
      heightFt: z.coerce.number().positive().optional()
    })).optional(),
    requirements: z.any().optional()
  });
  const p = schema.safeParse(preCleaned);
  if (!p.success) return res.status(400).json({ message: 'Invalid project payload' });

  const customerId = isCustomerRole(req.user.role) ? req.user.id : p.data.customerId;
  if (!customerId) return res.status(400).json({ message: 'Customer ID required' });

  const normName = normalizeText(p.data.name);
  const normLoc = normalizeText(p.data.location || 'Bengaluru');
  const idemHeader = req.headers['x-idempotency-key'];
  const idemKey = idemHeader ? `proj:${req.user.id}:${idemHeader}` : null;
  const cached = idemKey ? getIdempotentResult(idemKey) : null;
  if (cached && !p.data.allowDuplicate) {
    return res.status(cached.status).json(cached.body);
  }

  // Business-level duplicate detection scoped per customer / lead / property (NOT global project name)
  if (!p.data.allowDuplicate) {
    const custProjects = await prisma.project.findMany({ where: { customerId } });
    const dup = custProjects.find((ex) => {
      if (p.data.leadId && ex.leadId === p.data.leadId) return true;
      const sameName = normalizeText(ex.name) === normName;
      const sameProperty = p.data.propertyId && ex.propertyId === p.data.propertyId;
      const sameLoc = normalizeText(ex.location || 'Bengaluru') === normLoc;
      return sameName && (sameProperty || sameLoc);
    });
    if (dup) {
      return res.status(409).json({
        message: `Potential duplicate project detected for this customer: "${dup.name}" (${dup.projectNumber}).`,
        duplicateId: dup.id,
        existingProject: { id: dup.id, projectNumber: dup.projectNumber, name: dup.name, status: dup.status, location: dup.location }
      });
    }
  }

  const projectNumber = makeDocNumber('INT');
  const roomsInput = p.data.rooms && p.data.rooms.length > 0
    ? p.data.rooms
    : [{ name: 'Living Room', roomType: 'Living Room', lengthFt: 16, widthFt: 12, heightFt: 10 }];

  const project = await prisma.project.create({
    data: {
      projectNumber,
      name: p.data.name,
      propertyType: p.data.propertyType,
      location: p.data.location || 'Bengaluru',
      areaSqft: p.data.areaSqft || roomsInput.reduce((s, r) => s + r.lengthFt * r.widthFt, 0),
      budget: p.data.budget || 850000,
      designStyle: p.data.designStyle || 'Contemporary',
      packageTier: p.data.packageTier || 'Standard',
      status: 'REQUIREMENT_GATHERING',
      customerId,
      leadId: p.data.leadId || null,
      propertyId: p.data.propertyId || null,
      rooms: { create: roomsInput }
    },
    include: { customer: { select: { name: true, email: true } }, rooms: true }
  });

  if (p.data.requirements) {
    await prisma.projectRequirement.create({
      data: {
        projectId: project.id,
        designStyle: p.data.requirements.designStyle || project.designStyle,
        materialPref: p.data.requirements.materialPref || 'BWP Plywood & Matte Laminate',
        colourPref: p.data.requirements.colourPref || 'Warm Ivory & Bronze',
        furnitureReq: p.data.requirements.furnitureReq || '',
        storageReq: p.data.requirements.storageReq || '',
        kitchenReq: p.data.requirements.kitchenReq || '',
        lightingReq: p.data.requirements.lightingReq || '',
        ceilingReq: p.data.requirements.ceilingReq || '',
        civilWork: Boolean(p.data.requirements.civilWork),
        electricalWork: p.data.requirements.electricalWork !== false,
        plumbingWork: Boolean(p.data.requirements.plumbingWork),
        timelineWeeks: Number(p.data.requirements.timelineWeeks || 8),
        specialNotes: p.data.requirements.specialNotes || '',
        propertyAddressJson: p.data.requirements.propertyAddressJson || null,
        wizardDraftJson: p.data.requirements.wizardDraftJson || null,
        interiorScopeJson: p.data.requirements.interiorScopeJson || null,
        budgetJson: p.data.requirements.budgetJson || null,
        timelineJson: p.data.requirements.timelineJson || null,
        floorPlansJson: p.data.requirements.floorPlansJson || null
      }
    });
  }

  setIdempotentResult(idemKey, 201, project);
  await recordAudit(req.user.id, 'PROJECT_CREATED', 'Project', project.id, `${project.projectNumber}: ${project.name}`);
  res.status(201).json(project);
});

app.get('/api/projects/:id', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const full = await prisma.project.findUnique({
    where: { id: project.id },
    include: {
      customer: { select: { id: true, name: true, email: true, phone: true } },
      property: true,
      assignedDesigner: { select: { id: true, name: true, email: true } },
      assignedPm: { select: { id: true, name: true, email: true } },
      rooms: true,
      requirements: true,
      designs: { orderBy: { version: 'desc' } },
      estimates: { orderBy: { createdAt: 'desc' } },
      proposals: { orderBy: { version: 'desc' } },
      tasks: { orderBy: { startDay: 'asc' } },
      invoices: { orderBy: { createdAt: 'asc' } },
      documents: { orderBy: { createdAt: 'desc' } },
      shortlists: { include: { material: true } }
    }
  });
  res.json(full);
});

app.put('/api/projects/:id', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const schema = z.object({
    name: z.string().min(2).optional(),
    status: z.enum(['ENQUIRY', 'REQUIREMENT_GATHERING', 'DESIGN_IN_PROGRESS', 'ESTIMATION', 'PROPOSAL_SENT', 'EXECUTION', 'HANDOVER', 'COMPLETED', 'ON_HOLD']).optional(),
    location: z.string().optional(),
    budget: z.coerce.number().nonnegative().optional(),
    progressPct: z.coerce.number().int().min(0).max(100).optional(),
    propertyType: z.string().optional(),
    areaSqft: z.coerce.number().nonnegative().optional(),
    designStyle: z.string().optional(),
    packageTier: z.string().optional(),
    startDate: z.string().optional(),
    targetEndDate: z.string().optional(),
    assignedDesignerId: z.string().nullable().optional(),
    assignedPmId: z.string().nullable().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid project update fields' });

  const updated = await prisma.project.update({ where: { id: project.id }, data: parsed.data });
  await recordAudit(req.user.id, 'PROJECT_UPDATED', 'Project', updated.id, `${updated.projectNumber}: ${updated.status} (${updated.progressPct}%)`);
  res.json(updated);
});

app.put('/api/projects/:id/requirements', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const data = req.body || {};
  const updated = await prisma.projectRequirement.upsert({
    where: { projectId: project.id },
    create: {
      projectId: project.id,
      designStyle: data.designStyle || project.designStyle || 'Contemporary',
      materialPref: data.materialPref || 'BWP Plywood & Matte Laminate',
      colourPref: data.colourPref || 'Warm Ivory, Charcoal & Bronze',
      furnitureReq: data.furnitureReq || '',
      storageReq: data.storageReq || '',
      kitchenReq: data.kitchenReq || '',
      lightingReq: data.lightingReq || '',
      ceilingReq: data.ceilingReq || '',
      civilWork: Boolean(data.civilWork),
      electricalWork: data.electricalWork !== false,
      plumbingWork: Boolean(data.plumbingWork),
      timelineWeeks: Number(data.timelineWeeks || 8),
      specialNotes: data.specialNotes || '',
      propertyAddressJson: data.propertyAddressJson || null,
      wizardDraftJson: data.wizardDraftJson || null,
      interiorScopeJson: data.interiorScopeJson || null,
      budgetJson: data.budgetJson || null,
      timelineJson: data.timelineJson || null,
      floorPlansJson: data.floorPlansJson || null
    },
    update: {
      ...(data.designStyle !== undefined ? { designStyle: data.designStyle } : {}),
      ...(data.materialPref !== undefined ? { materialPref: data.materialPref } : {}),
      ...(data.colourPref !== undefined ? { colourPref: data.colourPref } : {}),
      ...(data.furnitureReq !== undefined ? { furnitureReq: data.furnitureReq } : {}),
      ...(data.storageReq !== undefined ? { storageReq: data.storageReq } : {}),
      ...(data.kitchenReq !== undefined ? { kitchenReq: data.kitchenReq } : {}),
      ...(data.lightingReq !== undefined ? { lightingReq: data.lightingReq } : {}),
      ...(data.ceilingReq !== undefined ? { ceilingReq: data.ceilingReq } : {}),
      ...(data.civilWork !== undefined ? { civilWork: Boolean(data.civilWork) } : {}),
      ...(data.electricalWork !== undefined ? { electricalWork: Boolean(data.electricalWork) } : {}),
      ...(data.plumbingWork !== undefined ? { plumbingWork: Boolean(data.plumbingWork) } : {}),
      ...(data.timelineWeeks !== undefined ? { timelineWeeks: Number(data.timelineWeeks) } : {}),
      ...(data.specialNotes !== undefined ? { specialNotes: data.specialNotes } : {}),
      ...(data.propertyAddressJson !== undefined ? { propertyAddressJson: data.propertyAddressJson } : {}),
      ...(data.wizardDraftJson !== undefined ? { wizardDraftJson: data.wizardDraftJson } : {}),
      ...(data.interiorScopeJson !== undefined ? { interiorScopeJson: data.interiorScopeJson } : {}),
      ...(data.budgetJson !== undefined ? { budgetJson: data.budgetJson } : {}),
      ...(data.timelineJson !== undefined ? { timelineJson: data.timelineJson } : {}),
      ...(data.floorPlansJson !== undefined ? { floorPlansJson: data.floorPlansJson } : {})
    }
  });
  res.json(updated);
});

// ── ROOMS ──────────────────────────────────────────────────────────────────────
app.get('/api/projects/:id/rooms', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  res.json(await prisma.room.findMany({ where: { projectId: project.id } }));
});

app.post('/api/projects/:id/rooms', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  const p = z.object({
    name: z.string().min(1),
    roomType: z.string().default('Living Room'),
    lengthFt: z.coerce.number().positive(),
    widthFt: z.coerce.number().positive(),
    heightFt: z.coerce.number().positive().default(10),
    flooringType: z.string().default('Porcelain Tile'),
    ceilingType: z.string().default('Gypsum Cove'),
    wallColor: z.string().default('#F7F5F0'),
    floorColor: z.string().default('#C89D66')
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid room dimensions' });
  const room = await prisma.room.create({ data: { ...p.data, projectId: project.id } });
  res.status(201).json(room);
});

app.put('/api/projects/:id/rooms/:roomId', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  const existing = await prisma.room.findFirst({ where: { id: req.params.roomId, projectId: project.id } });
  if (!existing) return res.status(404).json({ message: 'Room not found' });
  const p = z.object({
    name: z.string().min(1).optional(),
    roomType: z.string().optional(),
    lengthFt: z.coerce.number().positive().optional(),
    widthFt: z.coerce.number().positive().optional(),
    heightFt: z.coerce.number().positive().optional(),
    flooringType: z.string().optional(),
    ceilingType: z.string().optional(),
    wallColor: z.string().optional(),
    floorColor: z.string().optional()
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid room update dimensions' });
  const updated = await prisma.room.update({ where: { id: existing.id }, data: p.data });
  res.json(updated);
});

app.delete('/api/projects/:id/rooms/:roomId', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  await prisma.room.deleteMany({ where: { id: req.params.roomId, projectId: project.id } });
  res.json({ message: 'Room deleted' });
});

// ── 2D / 3D DESIGN VERSIONS (PERSISTENT) ───────────────────────────────────────
app.get('/api/projects/:id/designs', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  res.json(await prisma.designVersion.findMany({ where: { projectId: project.id }, orderBy: { version: 'desc' } }));
});

app.post('/api/projects/:id/designs', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const latest = await prisma.designVersion.findFirst({ where: { projectId: project.id }, orderBy: { version: 'desc' } });
  const version = (latest?.version || 0) + 1;
  const rawCanvas = req.body.canvasData || { roomLengthFt: 18, roomWidthFt: 14, wallHeightFt: 10, items: [] };
  const normalizedCanvas = {
    ...rawCanvas,
    roomLengthFt: Number(rawCanvas.roomLengthFt || 18),
    roomWidthFt: Number(rawCanvas.roomWidthFt || 14),
    wallHeightFt: Number(rawCanvas.wallHeightFt || rawCanvas.roomHeightFt || 10),
    items: Array.isArray(rawCanvas.items) ? rawCanvas.items : []
  };

  if (req.body.roomId) {
    const room = await prisma.room.findFirst({ where: { id: req.body.roomId, projectId: project.id } });
    if (room) {
      await prisma.room.update({
        where: { id: room.id },
        data: {
          lengthFt: normalizedCanvas.roomLengthFt,
          widthFt: normalizedCanvas.roomWidthFt,
          heightFt: normalizedCanvas.wallHeightFt,
          ...(normalizedCanvas.wallColor ? { wallColor: normalizedCanvas.wallColor } : {}),
          ...(normalizedCanvas.floorColor ? { floorColor: normalizedCanvas.floorColor } : {})
        }
      });
    }
  }

  const design = await prisma.designVersion.create({
    data: {
      projectId: project.id,
      roomId: req.body.roomId || null,
      version,
      title: req.body.title || `Interior Layout Revision v${version}`,
      status: req.body.status || 'DRAFT',
      canvasData: normalizedCanvas,
      notes: req.body.notes || '',
      createdBy: req.user.name
    }
  });
  await recordAudit(req.user.id, 'DESIGN_SAVED', 'DesignVersion', design.id, `Saved ${design.title}`);
  res.status(201).json(design);
});

app.patch('/api/designs/:id/status', auth(), async (req, res) => {
  const design = await prisma.designVersion.findUnique({ where: { id: req.params.id }, include: { project: true } });
  if (!design || (isCustomerRole(req.user.role) && design.project.customerId !== req.user.id)) {
    return res.status(404).json({ message: 'Design revision not found' });
  }
  const status = z.enum(['DRAFT', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'LOCKED']).safeParse(req.body.status);
  if (!status.success) return res.status(400).json({ message: 'Invalid status' });
  const updated = await prisma.designVersion.update({ where: { id: design.id }, data: { status: status.data, notes: req.body.notes ?? design.notes } });
  await recordAudit(req.user.id, `DESIGN_${status.data}`, 'DesignVersion', design.id, updated.title);
  res.json(updated);
});

// ── MATERIALS, SHORTLISTS & VENDORS ────────────────────────────────────────────
app.get('/api/materials', auth(), async (req, res) => {
  res.json(await prisma.material.findMany({ where: { companyId: req.user.companyId || 'default' }, include: { supplier: { select: { id: true, name: true } } }, orderBy: { category: 'asc' } }));
});

app.post('/api/materials', auth(['SUPER_ADMIN', 'ADMIN', 'PROCUREMENT', 'ESTIMATOR']), async (req, res) => {
  const p = z.object({
    name: z.string().min(2),
    category: z.string(),
    brand: z.string().optional(),
    spec: z.string().optional(),
    dimensions: z.string().optional(),
    unit: z.string(),
    costPrice: z.coerce.number().nonnegative().optional(),
    unitPrice: z.coerce.number().nonnegative(),
    gstPct: z.coerce.number().nonnegative().optional(),
    sku: z.string().optional(),
    stockQty: z.coerce.number().nonnegative().optional(),
    minStock: z.coerce.number().nonnegative().optional(),
    swatchColor: z.string().optional(),
    supplierId: z.string().optional()
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ message: 'Invalid material details' });
  const mat = await prisma.material.create({ data: { ...p.data, companyId: req.user.companyId || 'default' } });
  res.status(201).json(mat);
});

app.put('/api/materials/:id', auth(['SUPER_ADMIN', 'ADMIN', 'PROCUREMENT', 'ESTIMATOR']), async (req, res) => {
  const existing = await prisma.material.findFirst({ where: { id: req.params.id, companyId: req.user.companyId || 'default' } });
  if (!existing) return res.status(404).json({ message: 'Material not found' });
  const mat = await prisma.material.update({ where: { id: req.params.id }, data: req.body });
  res.json(mat);
});

app.post('/api/projects/:id/shortlist', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  const material = await prisma.material.findFirst({ where: { id: req.body.materialId, companyId: req.user.companyId || 'default' } });
  if (!material) return res.status(404).json({ message: 'Material not found' });
  const item = await prisma.projectMaterial.create({
    data: { projectId: project.id, materialId: material.id, roomName: req.body.roomName || 'General', quantity: Number(req.body.quantity || 1) },
    include: { material: true }
  });
  res.status(201).json(item);
});

app.delete('/api/projects/:id/shortlist/:shortlistId', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  await prisma.projectMaterial.deleteMany({ where: { id: req.params.shortlistId, projectId: project.id } });
  res.json({ message: 'Removed from shortlist' });
});

app.get('/api/vendors', auth(STAFF_ROLES), async (req, res) => {
  res.json(await prisma.vendor.findMany({ where: { companyId: req.user.companyId || 'default' }, include: { _count: { select: { materials: true, purchaseOrders: true } } }, orderBy: { name: 'asc' } }));
});

app.post('/api/vendors', auth(['SUPER_ADMIN', 'ADMIN', 'PROCUREMENT']), async (req, res) => {
  const v = await prisma.vendor.create({ data: { ...req.body, companyId: req.user.companyId || 'default' } });
  res.status(201).json(v);
});

// ── AUTOMATED FORMULA-DRIVEN BOM & BOQ ENGINE ──────────────────────────────────
app.post('/api/projects/:id/estimate', auth(), async (req, res) => {
  const project = await prisma.project.findFirst({
    where: { id: req.params.id, ...(isCustomerRole(req.user.role) ? { customerId: req.user.id } : {}) },
    include: { rooms: true, designs: { orderBy: { version: 'desc' }, take: 1 } }
  });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const [materials, configSetting] = await Promise.all([
    prisma.material.findMany({ where: { companyId: req.user.companyId || 'default' } }),
    prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } })
  ]);

  const designItems = project.designs?.[0]?.canvasData?.items || [];
  const packageTier = req.body.packageType || project.packageTier || 'Standard';
  const discount = Number(req.body.discount || 0);

  const calc = generateProjectEstimation({
    project,
    rooms: project.rooms,
    designItems,
    materials,
    config: configSetting?.value || {},
    packageTier,
    discount
  });

  const estimate = await prisma.estimate.create({
    data: {
      projectId: project.id,
      packageType: calc.packageType,
      materialCost: calc.materialCost,
      labourCost: calc.labourCost,
      designFee: calc.designFee,
      pmFee: calc.pmFee,
      transportCost: calc.transportCost,
      discount: calc.discount,
      wastagePct: calc.wastagePct,
      subtotal: calc.subtotal,
      tax: calc.tax,
      total: calc.total,
      bom: calc.bom,
      boq: calc.boq,
      notes: `Auto-computed from ${project.rooms.length} room measurements & ${designItems.length} 2D layout objects.`
    }
  });

  await recordAudit(req.user.id, 'ESTIMATE_GENERATED', 'Estimate', estimate.id, `${packageTier} BOQ Total ₹${estimate.total}`);
  res.status(201).json(estimate);
});

app.put('/api/estimates/:id', auth(), requirePermission('projects', 'EDIT'), async (req, res) => {
  const existing = await prisma.estimate.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ message: 'Estimate not found' });
  const scopedProj = await accessibleProject(existing.projectId, req.user, 'projects', 'EDIT');
  if (!scopedProj) return res.status(404).json({ message: 'Estimate project not found or access denied' });

  const boq = req.body.boq || existing.boq;
  const bom = req.body.bom || existing.bom;
  const materialCost = boq.reduce((s, r) => s + Math.round(Number(r.quantity) * Number(r.matRate || 0)), 0);
  const labourCost = boq.reduce((s, r) => s + Math.round(Number(r.quantity) * Number(r.labRate || 0)), 0);
  const subtotal = materialCost + labourCost + existing.designFee + existing.pmFee + existing.transportCost - Number(req.body.discount ?? existing.discount);
  const tax = Math.round(subtotal * 0.18);
  const total = subtotal + tax;

  const updated = await prisma.estimate.update({
    where: { id: existing.id },
    data: { boq, bom, materialCost, labourCost, subtotal, tax, total }
  });
  res.json(updated);
});

// ── QUOTATIONS & PROPOSALS (WITH TRANSACTIONAL AUTO-PROJECT/INVOICE WORKFLOW) ─
app.get('/api/projects/:id/proposals', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  res.json(await prisma.proposal.findMany({ where: { projectId: project.id }, orderBy: { version: 'desc' } }));
});

app.post('/api/projects/:id/proposals', auth(['SUPER_ADMIN', 'ADMIN', 'DESIGNER', 'ESTIMATOR', 'PROJECT_MANAGER']), async (req, res) => {
  const project = await prisma.project.findUnique({ where: { id: req.params.id } });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const latest = await prisma.proposal.findFirst({ where: { projectId: project.id }, orderBy: { version: 'desc' } });
  const version = (latest?.version || 0) + 1;

  const proposal = await prisma.proposal.create({
    data: {
      proposalNumber: `PROP-${project.projectNumber}-V${version}`,
      projectId: project.id,
      title: req.body.title || `${project.name} — Turnkey Proposal v${version}`,
      description: req.body.description || 'Complete modular interiors, civil finishes, lighting & supervision.',
      scopeSummary: req.body.scopeSummary || `${project.areaSqft} sq.ft turnkey scope`,
      timelineWeeks: Number(req.body.timelineWeeks || 8),
      amount: Number(req.body.amount || project.budget || 850000),
      status: 'SENT',
      version
    }
  });

  await prisma.project.update({ where: { id: project.id }, data: { status: 'PROPOSAL_SENT' } });
  await prisma.notification.create({
    data: {
      userId: project.customerId,
      title: 'New Quotation Proposal Received',
      message: `${proposal.title} (₹${proposal.amount.toLocaleString('en-IN')}) is ready for your digital approval.`,
      type: 'PROPOSAL'
    }
  });
  await recordAudit(req.user.id, 'PROPOSAL_SENT', 'Proposal', proposal.id, proposal.proposalNumber);
  res.status(201).json(proposal);
});

app.patch('/api/proposals/:id/status', auth(), async (req, res) => {
  const proposal = await prisma.proposal.findUnique({ where: { id: req.params.id }, include: { project: true } });
  if (!proposal || (isCustomerRole(req.user.role) && proposal.project.customerId !== req.user.id)) {
    return res.status(404).json({ message: 'Proposal not found' });
  }
  if (proposal.status === 'APPROVED') {
    return res.status(409).json({ message: 'Approved proposals are immutable. Publish a new proposal version for subsequent revisions.' });
  }
  const status = z.enum(['APPROVED', 'REJECTED', 'DRAFT', 'SENT', 'IN_REVISION']).safeParse(req.body.status);
  if (!status.success) return res.status(400).json({ message: 'Invalid status' });

  const updated = await prisma.$transaction(async (tx) => {
    const pUpd = await tx.proposal.update({
      where: { id: proposal.id },
      data: {
        status: status.data,
        customerComment: req.body.customerComment || proposal.customerComment,
        approvedAt: status.data === 'APPROVED' ? new Date() : proposal.approvedAt
      }
    });

    if (status.data === 'APPROVED') {
      await tx.project.update({
        where: { id: proposal.projectId },
        data: { status: 'EXECUTION', budget: proposal.amount, progressPct: Math.max(45, proposal.project.progressPct) }
      });

      const existingInvCount = await tx.invoice.count({ where: { projectId: proposal.projectId } });
      if (existingInvCount === 0) {
        const stages = [
          { label: 'Booking & Design Signoff (10%)', pct: 0.1, status: 'DUE', days: 3 },
          { label: 'Factory Production & Material Dispatch (40%)', pct: 0.4, status: 'UPCOMING', days: 14 },
          { label: 'Site Installation & Finishing (30%)', pct: 0.3, status: 'UPCOMING', days: 30 },
          { label: 'Final Handover & Warranty Issuance (20%)', pct: 0.2, status: 'UPCOMING', days: 45 }
        ];
        for (let i = 0; i < stages.length; i++) {
          const totalAmount = Math.round(proposal.amount * stages[i].pct);
          const baseAmount = Math.round(totalAmount / 1.18);
          const gstAmount = totalAmount - baseAmount;
          const due = new Date(Date.now() + stages[i].days * 86400000).toISOString().slice(0, 10);
          await tx.invoice.create({
            data: {
              invoiceNumber: `INV-${proposal.project.projectNumber}-${i + 1}`,
              projectId: proposal.projectId,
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
    return pUpd;
  });

  await recordAudit(req.user.id, `PROPOSAL_${status.data}`, 'Proposal', proposal.id, req.body.customerComment || '');
  res.json(updated);
});

// ── TASKS & EXECUTION TRACKING ─────────────────────────────────────────────────
app.get('/api/projects/:id/tasks', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user);
  if (!project) return res.status(404).json({ message: 'Project not found' });
  res.json(await prisma.task.findMany({ where: { projectId: project.id }, orderBy: { startDay: 'asc' } }));
});

app.post('/api/projects/:id/tasks', auth(STAFF_ROLES), async (req, res) => {
  const project = await prisma.project.findUnique({ where: { id: req.params.id } });
  if (!project) return res.status(404).json({ message: 'Project not found' });
  const task = await prisma.task.create({
    data: {
      projectId: project.id,
      title: req.body.title,
      phase: req.body.phase || 'Execution',
      category: req.body.category || 'General',
      assignee: req.body.assignee || 'Site Supervisor',
      status: req.body.status || 'PENDING',
      progressPct: Number(req.body.progressPct || 0),
      startDay: Number(req.body.startDay || 1),
      durationDay: Number(req.body.durationDay || 5),
      dueDate: req.body.dueDate || ''
    }
  });
  res.status(201).json(task);
});

app.patch('/api/tasks/:id', auth([...STAFF_ROLES, 'CONTRACTOR']), async (req, res) => {
  const task = await prisma.task.update({ where: { id: req.params.id }, data: req.body });
  // Recalculate project completion %
  const allTasks = await prisma.task.findMany({ where: { projectId: task.projectId } });
  if (allTasks.length > 0) {
    const avg = Math.round(allTasks.reduce((s, t) => s + (t.status === 'COMPLETED' ? 100 : t.progressPct), 0) / allTasks.length);
    await prisma.project.update({ where: { id: task.projectId }, data: { progressPct: avg } });
  }
  res.json(task);
});

// ── PROCUREMENT & PURCHASE ORDERS (STOCK SYNC) ─────────────────────────────────
app.get('/api/purchase-orders', auth([...STAFF_ROLES, 'VENDOR']), async (_req, res) => {
  res.json(await prisma.purchaseOrder.findMany({
    include: { vendor: true, project: { select: { id: true, name: true, projectNumber: true } } },
    orderBy: { createdAt: 'desc' }
  }));
});

app.post('/api/purchase-orders', auth(['SUPER_ADMIN', 'ADMIN', 'PROCUREMENT', 'PROJECT_MANAGER']), async (req, res) => {
  const items = req.body.items || [];
  const totalAmount = items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.rate || 0), 0);
  const po = await prisma.purchaseOrder.create({
    data: {
      poNumber: `PO-2026-${Math.floor(500 + Math.random() * 499)}`,
      projectId: req.body.projectId || null,
      vendorId: req.body.vendorId,
      items,
      totalAmount,
      status: 'ISSUED',
      expectedDate: req.body.expectedDate || ''
    },
    include: { vendor: true }
  });
  await recordAudit(req.user.id, 'PO_ISSUED', 'PurchaseOrder', po.id, `${po.poNumber} ₹${totalAmount}`);
  res.status(201).json(po);
});

app.patch('/api/purchase-orders/:id/receive', auth(['SUPER_ADMIN', 'ADMIN', 'PROCUREMENT', 'PROJECT_MANAGER']), async (req, res) => {
  const po = await prisma.purchaseOrder.findUnique({ where: { id: req.params.id } });
  if (!po) return res.status(404).json({ message: 'PO not found' });
  if (po.status === 'RECEIVED') return res.status(400).json({ message: 'PO already received into inventory' });

  const updated = await prisma.$transaction(async (tx) => {
    const poUpd = await tx.purchaseOrder.update({
      where: { id: po.id },
      data: { status: 'RECEIVED', receivedAt: new Date() }
    });
    for (const item of po.items || []) {
      if (item.sku) {
        await tx.material.updateMany({
          where: { companyId: req.user.companyId || 'default', sku: item.sku },
          data: { stockQty: { increment: Number(item.qty || 0) } }
        });
      }
    }
    return poUpd;
  });

  await recordAudit(req.user.id, 'GRN_RECORDED', 'PurchaseOrder', po.id, `Received ${po.poNumber} into stock`);
  res.json(updated);
});

// ── FINANCE: INVOICES, RAZORPAY HMAC VERIFICATION & EXPENSES ────────────────────
function getRazorpayGatewaySecret() {
  if (process.env.RAZORPAY_KEY_SECRET) return process.env.RAZORPAY_KEY_SECRET;
  if (!isProd && process.env.PAYMENT_SANDBOX_SECRET) return process.env.PAYMENT_SANDBOX_SECRET;
  if (!isProd) return DEV_SANDBOX_PAYMENT_SECRET;
  return null;
}

app.get('/api/invoices', auth(), async (req, res) => {
  const isCust = isCustomerRole(req.user.role);
  if (!isCust) {
    const perm = await checkUserPermission(req.user, 'invoices', 'VIEW');
    if (!perm.allowed) return res.status(403).json({ message: 'Access denied: missing permission invoices.view' });
  }
  const where = isCust
    ? { project: { customerId: req.user.id } }
    : { project: { companyId: req.user.companyId || 'default' } };
  res.json(await prisma.invoice.findMany({
    where,
    include: { project: { select: { id: true, name: true, projectNumber: true, customer: { select: { name: true } } } } },
    orderBy: { createdAt: 'desc' }
  }));
});

app.post('/api/invoices/:id/razorpay-order', auth(), async (req, res) => {
  const inv = await prisma.invoice.findUnique({ where: { id: req.params.id }, include: { project: true } });
  const isCust = isCustomerRole(req.user.role);
  if (!inv || (isCust && inv.project.customerId !== req.user.id)) {
    return res.status(404).json({ message: 'Invoice not found' });
  }
  if (!isCust) {
    const perm = await checkUserPermission(req.user, 'payments', 'CREATE');
    if (!perm.allowed) return res.status(403).json({ message: 'Insufficient permissions to initiate invoice payment' });
  }
  if (inv.status === 'PAID') {
    return res.status(409).json({ message: 'Invoice is already settled.' });
  }

  const amountPaise = Math.round(Number(inv.totalAmount) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
    return res.status(400).json({ message: 'Invalid invoice amount for payment.' });
  }

  let orderId = null;
  let keyMode = 'UNCONFIGURED';

  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    const basicAuth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${basicAuth}` },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: inv.invoiceNumber,
        notes: { invoiceId: inv.id, projectId: inv.projectId }
      })
    });
    if (!rzpRes.ok) {
      return res.status(502).json({ message: 'Payment gateway order creation failed. Please retry.' });
    }
    const rzpOrder = await rzpRes.json();
    orderId = rzpOrder.id;
    keyMode = 'RAZORPAY_LIVE';
  } else {
    if (isProd) {
      return res.status(503).json({
        message: 'Payment gateway is not configured on this server (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing).'
      });
    }
    orderId = `order_SBX_${crypto.randomBytes(8).toString('hex')}`;
    keyMode = 'SANDBOX_HMAC';
  }

  await prisma.invoice.update({
    where: { id: inv.id },
    data: { razorpayOrderId: orderId, currency: 'INR' }
  });

  res.json({
    orderId,
    amountPaise,
    currency: 'INR',
    keyId: process.env.RAZORPAY_KEY_ID || null,
    keyMode,
    invoiceNumber: inv.invoiceNumber
  });
});

app.post('/api/invoices/:id/verify-payment', auth(), async (req, res) => {
  const inv = await prisma.invoice.findUnique({ where: { id: req.params.id }, include: { project: true } });
  const isCust = isCustomerRole(req.user.role);
  if (!inv || (isCust && inv.project.customerId !== req.user.id)) {
    return res.status(404).json({ message: 'Invoice not found' });
  }
  if (!isCust) {
    const perm = await checkUserPermission(req.user, 'payments', 'CREATE');
    if (!perm.allowed) return res.status(403).json({ message: 'Insufficient permissions to verify payment' });
  }

  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    orderId,
    paymentMode,
    transactionRef,
    amount,
    currency = 'INR'
  } = req.body || {};

  const effOrderId = razorpay_order_id || orderId;
  const effPaymentId = razorpay_payment_id || transactionRef;

  if (inv.status === 'PAID') {
    if (effPaymentId && inv.transactionRef === effPaymentId) {
      return res.json(inv); // Safe idempotent replay for already-settled payment
    }
    return res.status(409).json({ message: 'Invoice is already settled.' });
  }

  if (String(currency).toUpperCase() !== 'INR' || inv.currency !== 'INR') {
    return res.status(400).json({ message: 'Only INR currency payments are accepted.' });
  }
  if (amount !== undefined && Math.round(Number(amount)) !== Math.round(inv.totalAmount)) {
    return res.status(400).json({ message: `Payment amount mismatch. Expected INR ${inv.totalAmount}.` });
  }

  const secret = getRazorpayGatewaySecret();
  if (!secret) {
    return res.status(503).json({ message: 'Payment verification unavailable: gateway secret is not configured.' });
  }
  if (!effOrderId || !effPaymentId || !razorpay_signature) {
    return res.status(400).json({ message: 'Verified Razorpay orderId, paymentId, and HMAC signature are required.' });
  }
  if (inv.razorpayOrderId && effOrderId !== inv.razorpayOrderId) {
    return res.status(400).json({ message: 'Order ID does not match the server-issued order for this invoice.' });
  }
  if (!verifyRazorpayPaymentSignature({ orderId: effOrderId, paymentId: effPaymentId, signature: razorpay_signature, secret })) {
    await recordAudit(req.user.id, 'PAYMENT_SIGNATURE_FAILED', 'Invoice', inv.id, `Rejected invalid signature for ${effPaymentId}`);
    return res.status(403).json({ message: 'Payment signature verification failed.' });
  }

  const dupRef = await prisma.invoice.findFirst({ where: { transactionRef: effPaymentId } });
  if (dupRef) {
    return res.status(409).json({ message: `Duplicate transaction reference ${effPaymentId} already recorded on ${dupRef.invoiceNumber}.` });
  }

  try {
    const settled = await prisma.$transaction(async (tx) => {
      const claim = await tx.invoice.updateMany({
        where: { id: inv.id, status: { not: 'PAID' } },
        data: {
          status: 'PAID',
          paidAt: new Date(),
          paymentMode: paymentMode || (process.env.RAZORPAY_KEY_SECRET ? 'Razorpay' : 'Razorpay Sandbox HMAC'),
          razorpayOrderId: effOrderId,
          transactionRef: effPaymentId
        }
      });
      if (claim.count === 0) {
        const conflictErr = new Error('Invoice is already settled.');
        conflictErr.status = 409;
        throw conflictErr;
      }

      await tx.paymentTransaction.create({
        data: {
          invoiceId: inv.id,
          projectId: inv.projectId,
          userId: req.user.id,
          gateway: 'RAZORPAY',
          gatewayOrderId: effOrderId,
          gatewayPaymentId: effPaymentId,
          signatureVerified: true,
          amount: inv.totalAmount,
          currency: 'INR',
          status: 'CAPTURED'
        }
      });

      return tx.invoice.findUnique({ where: { id: inv.id } });
    });

    await recordAudit(req.user.id, 'PAYMENT_VERIFIED', 'Invoice', inv.id, `${inv.invoiceNumber} ₹${inv.totalAmount} (${effPaymentId})`);
    return res.json(settled);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ message: `Duplicate transaction reference ${effPaymentId}.` });
    }
    if (err.status === 409) {
      return res.status(409).json({ message: err.message });
    }
    throw err;
  }
});

app.post('/api/payments/razorpay/webhook', async (req, res) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || (!isProd ? DEV_SANDBOX_WEBHOOK_SECRET : null);
  if (!webhookSecret) {
    return res.status(503).json({ message: 'Razorpay webhook secret not configured.' });
  }
  const sigHeader = req.headers['x-razorpay-signature'];
  const rawBody = req.rawBody || JSON.stringify(req.body || {});
  if (!verifyRazorpayWebhookSignature(rawBody, sigHeader, webhookSecret)) {
    return res.status(403).json({ message: 'Invalid Razorpay webhook signature.' });
  }

  const event = req.body?.event;
  const paymentEntity = req.body?.payload?.payment?.entity;
  if (event === 'payment.captured' && paymentEntity?.order_id && paymentEntity?.id) {
    const inv = await prisma.invoice.findFirst({ where: { razorpayOrderId: paymentEntity.order_id } });
    if (inv && inv.status !== 'PAID') {
      const paidINR = Math.round(Number(paymentEntity.amount || 0) / 100);
      if (paymentEntity.currency === 'INR' && paidINR === Math.round(inv.totalAmount)) {
        await prisma.$transaction(async (tx) => {
          const claim = await tx.invoice.updateMany({
            where: { id: inv.id, status: { not: 'PAID' } },
            data: { status: 'PAID', paidAt: new Date(), paymentMode: 'Razorpay Webhook', transactionRef: paymentEntity.id }
          });
          if (claim.count > 0) {
            await tx.paymentTransaction.create({
              data: {
                invoiceId: inv.id,
                projectId: inv.projectId,
                gateway: 'RAZORPAY_WEBHOOK',
                gatewayOrderId: paymentEntity.order_id,
                gatewayPaymentId: paymentEntity.id,
                signatureVerified: true,
                amount: inv.totalAmount,
                currency: 'INR',
                status: 'CAPTURED'
              }
            });
          }
        });
      }
    }
  }
  res.json({ received: true });
});

app.get('/api/expenses', auth(), requirePermission('expenses', 'VIEW'), async (req, res) => {
  const scopeWhere = buildProjectScopeWhere(req.user, req.authScope);
  res.json(await prisma.expense.findMany({
    where: req.authScope === 'GLOBAL' || req.authScope === 'COMPANY' ? {} : { project: scopeWhere },
    include: { project: { select: { id: true, name: true, projectNumber: true } } },
    orderBy: { createdAt: 'desc' }
  }));
});

app.post('/api/expenses', auth(), requirePermission('expenses', 'CREATE'), async (req, res) => {
  const schema = z.object({
    projectId: z.string().optional().nullable(),
    title: z.string().min(2),
    category: z.string().default('Material'),
    amount: z.coerce.number().positive(),
    paidTo: z.string().optional(),
    expenseDate: z.string().optional(),
    notes: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Valid expense title and positive amount required.' });
  const exp = await prisma.expense.create({
    data: {
      projectId: parsed.data.projectId || null,
      title: parsed.data.title,
      category: parsed.data.category,
      amount: parsed.data.amount,
      paidTo: parsed.data.paidTo || '',
      expenseDate: parsed.data.expenseDate || new Date().toISOString().slice(0, 10),
      notes: parsed.data.notes || ''
    }
  });
  await recordAudit(req.user.id, 'EXPENSE_RECORDED', 'Expense', exp.id, `${exp.title} ₹${exp.amount}`);
  res.status(201).json(exp);
});

// ── DOCUMENTS & AUTHENTICATED PRIVATE FILE STREAMING ───────────────────────────
app.get('/api/projects/:id/documents', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user, 'documents', 'VIEW');
  if (!project) return res.status(404).json({ message: 'Project not found' });
  res.json(await prisma.document.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } }));
});

app.post('/api/projects/:id/documents', auth(), async (req, res) => {
  const project = await accessibleProject(req.params.id, req.user, 'documents', 'CREATE');
  if (!project) return res.status(404).json({ message: 'Project not found' });

  let fileUrl = '#uploaded';
  let storedFileName = null;
  let mimeType = null;
  let sizeBytes = null;

  if (req.body.base64Data && req.body.fileName) {
    const check = validateUploadPayload({
      fileName: req.body.fileName,
      base64Data: req.body.base64Data,
      mimeType: req.body.mimeType
    });
    if (!check.valid) {
      return res.status(400).json({ message: check.message });
    }
    storedFileName = check.storedFileName;
    mimeType = check.mimeType;
    sizeBytes = check.sizeBytes;
    fs.writeFileSync(path.join(privateUploadsDir, storedFileName), check.buffer);
  } else if (req.body.fileUrl) {
    const rawUrl = String(req.body.fileUrl).trim();
    if (!rawUrl.startsWith('https://') && !rawUrl.startsWith('#')) {
      return res.status(400).json({ message: 'Only HTTPS links or validated binary uploads are allowed.' });
    }
    fileUrl = rawUrl;
  }

  const doc = await prisma.document.create({
    data: {
      projectId: project.id,
      title: String(req.body.title || req.body.fileName || 'Uploaded Document').slice(0, 140),
      category: String(req.body.category || 'Floor Plan'),
      fileType: String(req.body.fileType || 'FILE'),
      fileUrl,
      storedFileName,
      mimeType,
      sizeBytes,
      uploadedBy: req.user.name
    }
  });

  if (storedFileName) {
    await prisma.document.update({
      where: { id: doc.id },
      data: { fileUrl: `/api/documents/${doc.id}/download` }
    });
    doc.fileUrl = `/api/documents/${doc.id}/download`;
  }

  await recordAudit(req.user.id, 'DOCUMENT_UPLOADED', 'Document', doc.id, doc.title);
  res.status(201).json(doc);
});

app.get('/api/documents/:docId/download', auth(), async (req, res) => {
  const doc = await prisma.document.findUnique({ where: { id: req.params.docId } });
  if (!doc) return res.status(404).json({ message: 'Document not found' });

  const project = await accessibleProject(doc.projectId, req.user, 'documents', 'VIEW');
  if (!project) return res.status(403).json({ message: 'Access denied to this project document' });

  let diskPath = null;
  if (doc.storedFileName) {
    const candidate = path.resolve(privateUploadsDir, path.basename(doc.storedFileName));
    if (candidate.startsWith(path.resolve(privateUploadsDir)) && fs.existsSync(candidate)) {
      diskPath = candidate;
    }
  } else if (doc.fileUrl?.startsWith('/uploads/')) {
    const legacyName = path.basename(doc.fileUrl);
    const candidate = path.resolve(uploadsDir, legacyName);
    if (candidate.startsWith(path.resolve(uploadsDir)) && fs.existsSync(candidate)) {
      diskPath = candidate;
    }
  }

  if (!diskPath) return res.status(404).json({ message: 'File binary not found in storage' });

  await recordAudit(req.user.id, 'DOCUMENT_DOWNLOADED', 'Document', doc.id, `Downloaded ${doc.title}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Disposition', `attachment; filename="${String(doc.title || 'document').replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
  if (doc.mimeType) res.setHeader('Content-Type', doc.mimeType);
  return res.sendFile(diskPath);
});

// ── SUPPORT TICKETS, NOTIFICATIONS, AUDIT LOGS & SETTINGS ──────────────────────
app.get('/api/tickets', auth(), async (req, res) => {
  const where = isCustomerRole(req.user.role) ? { customerId: req.user.id } : {};
  res.json(await prisma.supportTicket.findMany({
    where,
    include: { customer: { select: { name: true, email: true } }, project: { select: { name: true } } },
    orderBy: { updatedAt: 'desc' }
  }));
});

app.post('/api/tickets', auth(), async (req, res) => {
  const customerId = isCustomerRole(req.user.role) ? req.user.id : req.body.customerId;
  const ticket = await prisma.supportTicket.create({
    data: {
      customerId,
      projectId: req.body.projectId || null,
      subject: req.body.subject,
      category: req.body.category || 'General Query',
      priority: req.body.priority || 'NORMAL',
      status: 'OPEN',
      messages: [{ sender: req.user.name, role: req.user.role, text: req.body.message, time: new Date().toISOString().slice(0, 16).replace('T', ' ') }]
    }
  });
  res.status(201).json(ticket);
});

app.post('/api/tickets/:id/reply', auth(), async (req, res) => {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: req.params.id } });
  if (!ticket || (isCustomerRole(req.user.role) && ticket.customerId !== req.user.id)) {
    return res.status(404).json({ message: 'Ticket not found' });
  }
  const messages = [...(Array.isArray(ticket.messages) ? ticket.messages : []), {
    sender: req.user.name,
    role: req.user.role,
    text: req.body.text,
    time: new Date().toISOString().slice(0, 16).replace('T', ' ')
  }];
  const updated = await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: { messages, status: req.body.status || ticket.status }
  });
  res.json(updated);
});

app.get('/api/notifications', auth(), async (req, res) => {
  res.json(await prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 25 }));
});

app.patch('/api/notifications/read-all', auth(), async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user.id }, data: { isRead: true } });
  res.json({ ok: true });
});

app.get('/api/audit-logs', auth(), requirePermission('settings', 'VIEW'), async (_req, res) => {
  res.json(await prisma.auditLog.findMany({ take: 60, orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true, role: true } } } }));
});

app.get('/api/settings', auth(), async (_req, res) => {
  const setting = await prisma.systemSetting.findUnique({ where: { key: 'estimation_config' } });
  res.json(setting?.value || {});
});

app.put('/api/settings', auth(), requirePermission('settings', 'EDIT'), async (req, res) => {
  const setting = await prisma.systemSetting.upsert({
    where: { key: 'estimation_config' },
    update: { value: req.body },
    create: { key: 'estimation_config', value: req.body }
  });
  await recordAudit(req.user.id, 'SETTINGS_UPDATED', 'SystemSetting', 'estimation_config', 'Updated estimation & company rates');
  res.json(setting.value);
});

// ── AI ASSISTANT (CONFIGURABLE OPENAI + CONTEXT-ISOLATED ENGINE) ───────────────
app.get('/api/ai/sessions', auth(), async (req, res) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId.trim()
      ? req.query.projectId.trim()
      : undefined;
    const sessions = await listUserChatSessions(req.user, { projectId });
    res.json(sessions);
  } catch (err) {
    res.status(err instanceof AiServiceError ? err.status : 500).json({ message: err.message || 'Failed to load chat sessions' });
  }
});

app.get('/api/ai/sessions/:id', auth(), async (req, res) => {
  try {
    const session = await getUserChatSession(req.params.id, req.user);
    res.json(session);
  } catch (err) {
    res.status(err instanceof AiServiceError ? err.status : 500).json({ message: err.message || 'Failed to load chat session' });
  }
});

app.post('/api/ai/chat', auth(), aiChatLimiter, async (req, res) => {
  try {
    const result = await processAiChat({ user: req.user, body: req.body });
    res.json(result);
  } catch (err) {
    if (err instanceof AiServiceError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error('[AI] Unexpected chat error:', err.message);
    res.status(500).json({ message: 'Unable to process AI request right now. Please try again.' });
  }
});

// ── AI KNOWLEDGE BASE, DOCUMENT RAG & FLOOR PLAN ANALYSIS APIS ─────────────────
app.post('/api/ai/documents/upload', auth(['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN', 'STUDIO_MANAGER', 'PROJECT_MANAGER', 'DESIGNER', 'ESTIMATOR']), aiChatLimiter, async (req, res) => {
  const schema = z.object({
    fileName: z.string().min(1).max(260),
    base64Data: z.string().min(4),
    mimeType: z.string().optional().default(''),
    projectId: z.string().optional().nullable(),
    category: z.string().optional().default('AUTO'),
    extractedHintText: z.string().optional().default(''),
    autoProcess: z.boolean().optional().default(true)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues?.[0]?.message || 'Invalid upload payload' });
  }
  try {
    const doc = await uploadKnowledgeDocument({
      user: req.user,
      ...parsed.data
    });
    await recordAudit(req.user.id, 'AI_DOC_UPLOADED', 'KnowledgeDocument', doc.id, `${doc.originalFileName} (${doc.status})`);
    res.status(201).json(doc);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Failed to upload knowledge document' });
  }
});

app.post('/api/ai/documents/:id/process', auth(['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN', 'STUDIO_MANAGER', 'PROJECT_MANAGER', 'DESIGNER', 'ESTIMATOR']), async (req, res) => {
  try {
    const doc = await processKnowledgeDocument({
      documentId: req.params.id,
      user: req.user,
      extractedHintText: typeof req.body?.extractedHintText === 'string' ? req.body.extractedHintText : ''
    });
    res.json(doc);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Failed to process knowledge document' });
  }
});

app.get('/api/ai/documents', auth(), async (req, res) => {
  try {
    const permissions = await resolveUserAiPermissions(req.user);
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId.trim() ? req.query.projectId.trim() : null;
    const docs = await listKnowledgeDocuments({ user: req.user, permissions, projectId });
    res.json(docs);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Failed to list knowledge documents' });
  }
});

app.get('/api/ai/documents/:id/status', auth(), async (req, res) => {
  try {
    const permissions = await resolveUserAiPermissions(req.user);
    const doc = await getKnowledgeDocumentForUser({ documentId: req.params.id, user: req.user, permissions });
    res.json({
      id: doc.id,
      fileName: doc.originalFileName,
      category: doc.category,
      status: doc.status,
      extractionConfidence: doc.extractionConfidence,
      pageCount: doc.pageCount,
      worksheetCount: doc.worksheetCount,
      chunkCount: doc.chunks.length,
      warnings: doc.warnings || [],
      errorMessage: doc.errorMessage || null,
      updatedAt: doc.updatedAt
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Failed to fetch document status' });
  }
});

app.get('/api/ai/documents/:id/preview', auth(), async (req, res) => {
  try {
    const permissions = await resolveUserAiPermissions(req.user);
    const doc = await getKnowledgeDocumentForUser({ documentId: req.params.id, user: req.user, permissions });
    res.json({
      id: doc.id,
      originalFileName: doc.originalFileName,
      category: doc.category,
      status: doc.status,
      projectId: doc.projectId,
      customerName: doc.customerName,
      isSharedLibrary: doc.isSharedLibrary,
      extractionConfidence: doc.extractionConfidence,
      pageCount: doc.pageCount,
      worksheetCount: doc.worksheetCount,
      warnings: doc.warnings || [],
      structuredData: doc.structuredData || {},
      chunks: doc.chunks,
      createdAt: doc.createdAt
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Failed to preview knowledge document' });
  }
});

app.post('/api/ai/documents/:id/confirm-project', auth(['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN', 'STUDIO_MANAGER', 'PROJECT_MANAGER']), async (req, res) => {
  const schema = z.object({
    projectId: z.string().nullable().optional(),
    isSharedLibrary: z.boolean().optional().default(false),
    markIndexed: z.boolean().optional().default(true)
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ message: 'Invalid confirmation payload' });
  }
  try {
    const updated = await confirmDocumentProjectAssociation({
      documentId: req.params.id,
      ...parsed.data,
      user: req.user
    });
    await recordAudit(
      req.user.id,
      'AI_DOC_CONFIRMED',
      'KnowledgeDocument',
      updated.id,
      `projectId=${updated.projectId || 'none'} shared=${updated.isSharedLibrary} status=${updated.status}`
    );
    res.json(updated);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Failed to confirm document association' });
  }
});

app.delete('/api/ai/documents/:id', auth(['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN']), async (req, res) => {
  try {
    const result = await deleteKnowledgeDocument({ documentId: req.params.id, user: req.user });
    await recordAudit(req.user.id, 'AI_DOC_DELETED', 'KnowledgeDocument', req.params.id, result.fileName);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Failed to delete knowledge document' });
  }
});

app.post('/api/ai/floorplan/analyse', auth(), aiChatLimiter, async (req, res) => {
  const schema = z.object({
    fileName: z.string().min(1).max(260),
    base64Data: z.string().min(4),
    mimeType: z.string().optional().default('image/png'),
    extractedHintText: z.string().optional().default(''),
    projectId: z.string().optional().nullable(),
    confirmSaveRooms: z.boolean().optional().default(false),
    verifiedRooms: z.array(z.object({
      name: z.string().min(1),
      roomType: z.string().optional().default('Room'),
      lengthFt: z.coerce.number().positive(),
      widthFt: z.coerce.number().positive(),
      heightFt: z.coerce.number().positive().optional().default(10)
    })).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues?.[0]?.message || 'Invalid floor plan request' });
  }

  const check = validateUploadPayload({
    fileName: parsed.data.fileName,
    base64Data: parsed.data.base64Data,
    mimeType: parsed.data.mimeType
  });
  if (!check.valid) {
    return res.status(400).json({ message: check.error || 'Invalid floor plan image' });
  }

  try {
    const permissions = await resolveUserAiPermissions(req.user);
    const scopeWhere = buildProjectScopeWhere(req.user, permissions.projectScope);
    const existingProjects = await prisma.project.findMany({
      where: scopeWhere,
      select: { id: true, name: true, location: true, customer: { select: { name: true } } },
      take: 40
    });

    const analysis = await analyseFloorPlan({
      buffer: check.buffer,
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      extractedHintText: parsed.data.extractedHintText,
      existingProjects
    });

    let savedRooms = [];
    if (parsed.data.confirmSaveRooms && parsed.data.projectId && parsed.data.verifiedRooms?.length) {
      const scoped = await accessibleProject(parsed.data.projectId, req.user, 'projects', 'EDIT');
      if (!scoped) {
        return res.status(403).json({ message: 'Access denied: cannot save rooms to this project' });
      }
      for (const rm of parsed.data.verifiedRooms) {
        const created = await prisma.room.create({
          data: {
            projectId: scoped.id,
            name: rm.name.trim(),
            roomType: rm.roomType || 'Room',
            lengthFt: rm.lengthFt,
            widthFt: rm.widthFt,
            heightFt: rm.heightFt || 10
          }
        });
        savedRooms.push(created);
      }
    }

    res.json({ analysis, savedRooms });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Floor plan analysis failed' });
  }
});

app.post('/api/ai/knowledge/reindex', auth(['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN']), async (req, res) => {
  try {
    const documentId = typeof req.body?.documentId === 'string' && req.body.documentId.trim() ? req.body.documentId.trim() : null;
    const result = await reindexKnowledgeDocuments({ user: req.user, documentId });
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Knowledge reindex failed' });
  }
});

app.post('/api/ai/knowledge/test', auth(['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN', 'STUDIO_MANAGER', 'PROJECT_MANAGER', 'ESTIMATOR']), async (req, res) => {
  const schema = z.object({
    query: z.string().trim().min(1).max(1000),
    projectId: z.string().optional().nullable(),
    topK: z.coerce.number().int().min(1).max(15).optional().default(5),
    includeNeedsReview: z.boolean().optional().default(false)
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ message: 'Provide a valid search query' });
  }
  try {
    if (parsed.data.projectId) {
      const scoped = await accessibleProject(parsed.data.projectId, req.user, 'projects', 'VIEW');
      if (!scoped) {
        return res.status(403).json({ message: 'Access denied: project is not accessible' });
      }
    }
    const permissions = await resolveUserAiPermissions(req.user);
    const chunks = await retrieveKnowledgeChunks({
      query: parsed.data.query,
      user: req.user,
      permissions,
      projectId: parsed.data.projectId || null,
      topK: parsed.data.topK,
      includeNeedsReview: parsed.data.includeNeedsReview
    });
    res.json({ query: parsed.data.query, matchCount: chunks.length, chunks });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message || 'Retrieval test failed' });
  }
});

// ── MODULAR ENTERPRISE ERP ROUTERS ─────────────────────────────────────────────
app.use('/api/crm', crmRoutes);
app.use('/api/meta', metaRoutes);
app.use('/api/rbac', rbacRoutes);
app.use('/api', workOrderRoutes);
app.use('/api/partners', partnerRoutes);
app.use('/api/labour', labourRoutes);
app.use('/api/execution', executionRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api', financeReportRoutes);
app.use('/api', engineeringRoutes);
app.use('/api/import', importRoutes);
app.use('/api/floorplans', floorPlanRoutes);
app.use('/api/design', designRoutes);

if (fs.existsSync(frontendDistDir)) {
  app.use(express.static(frontendDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path === '/health') {
      return next();
    }
    res.sendFile(path.join(frontendDistDir, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('Unhandled API Error:', isProd ? err.message : err);
  const status = err.status || 500;
  res.status(status).json({
    message: isProd && status >= 500 ? 'Internal server error' : (err.message || 'Internal server error')
  });
});

process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', isProd ? err?.message : err);
});

const PORT = envConfig.port;
const HOST = envConfig.host;

async function startServer() {
  try {
    await prisma.$connect();
    console.log(`[db] Connected to ${envConfig.databaseProvider} database.`);
  } catch (err) {
    console.error('[FATAL] Database connection failed:', err.message);
    process.exit(1);
  }

  try {
    await seedRbacIfEmpty();
    if (envConfig.enableAdminBootstrap) {
      await runAdminBootstrap({ env: process.env, prisma });
    }
    if (envConfig.enableDemoSeed) {
      await seedIfEmpty();
    } else {
      console.log('[seed] Demo seeding skipped (ENABLE_DEMO_SEED is disabled).');
    }
  } catch (err) {
    console.error('[seed] Initialization warning:', err.message);
  }

  const server = app.listen(PORT, HOST, () => {
    const summary = getPublicEnvSummary(process.env);
    console.log(
      `DezineStreetStudio ERP API v${APP_VERSION} listening on http://${HOST}:${PORT} (env=${summary.nodeEnv}, db=${summary.databaseProvider}, ai=${summary.ai.activeChatProvider})`
    );
  });

  const shutdown = (signal) => {
    console.log(`[server] Received ${signal}; shutting down gracefully...`);
    server.close(async () => {
      try {
        await prisma.$disconnect();
      } catch {
        // ignore disconnect error during shutdown
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
