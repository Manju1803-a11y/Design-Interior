import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { auth, requirePermission, loadUserPermissionsPayload, recordAudit } from '../middleware/auth.js';
import { prisma, ADMIN_ROLES } from '../utils/roles.js';
import { RBAC_MODULES, RBAC_ACTIONS, DATA_SCOPES, invalidateRbacCache } from '../services/rbacService.js';

const router = express.Router();

// Current user's resolved permissions & modules
router.get('/me', auth(), async (req, res) => {
  const permissions = await loadUserPermissionsPayload(req.user);
  res.json({
    user: req.user,
    permissions,
    modules: Object.keys(permissions)
  });
});

// List all permissions catalog
router.get('/permissions', auth(), requirePermission('role_management', 'VIEW'), async (_req, res) => {
  const permissions = await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] });
  res.json({ modules: RBAC_MODULES, actions: RBAC_ACTIONS, dataScopes: DATA_SCOPES, permissions });
});

// List roles & their permission matrices
router.get('/roles', auth(), requirePermission('role_management', 'VIEW'), async (req, res) => {
  const where = req.authScope === 'GLOBAL' ? {} : { companyId: req.user.companyId || 'default' };
  const roles = await prisma.role.findMany({
    where: { OR: [{ isSystemRole: true }, where] },
    include: {
      permissions: { include: { permission: true } },
      _count: { select: { users: true } }
    },
    orderBy: [{ isSystemRole: 'desc' }, { name: 'asc' }]
  });
  res.json(roles);
});

// Create custom role
router.post('/roles', auth(), requirePermission('role_management', 'CREATE'), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(40),
    displayName: z.string().min(2),
    description: z.string().optional(),
    copyFromRoleId: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid role details' });

  const cleanName = parsed.data.name.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const existing = await prisma.role.findUnique({ where: { name: cleanName } });
  if (existing) return res.status(409).json({ message: `Role ${cleanName} already exists` });

  const created = await prisma.$transaction(async (tx) => {
    const role = await tx.role.create({
      data: {
        name: cleanName,
        displayName: parsed.data.displayName.trim(),
        description: parsed.data.description || '',
        isSystemRole: false,
        companyId: req.user.companyId || 'default'
      }
    });
    if (parsed.data.copyFromRoleId) {
      const sourcePerms = await tx.rolePermission.findMany({ where: { roleId: parsed.data.copyFromRoleId } });
      for (const sp of sourcePerms) {
        await tx.rolePermission.create({
          data: { roleId: role.id, permissionId: sp.permissionId, dataScope: sp.dataScope }
        });
      }
    }
    return role;
  });

  invalidateRbacCache();
  await recordAudit(req.user.id, 'RBAC_ROLE_CREATED', 'Role', created.id, `Created role ${created.name}`);
  res.status(201).json(created);
});

// Update role permission matrix (transactional + invalidates sessions for affected users)
router.put('/roles/:id/permissions', auth(), requirePermission('role_management', 'EDIT'), async (req, res) => {
  const schema = z.object({
    permissions: z.array(z.object({
      module: z.string(),
      action: z.string(),
      dataScope: z.enum(['OWN', 'ASSIGNED', 'TEAM', 'PROJECT', 'DEPARTMENT', 'COMPANY', 'GLOBAL'])
    }))
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid permission matrix payload' });

  const role = await prisma.role.findUnique({ where: { id: req.params.id } });
  if (!role) return res.status(404).json({ message: 'Role not found' });
  if (role.name === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ message: 'Only SUPER_ADMIN can modify SUPER_ADMIN permissions' });
  }

  const allPerms = await prisma.permission.findMany();
  const permByKey = new Map(allPerms.map((p) => [`${p.module}:${p.action}`, p.id]));

  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
    for (const item of parsed.data.permissions) {
      const permId = permByKey.get(`${item.module}:${item.action}`);
      if (!permId) continue;
      await tx.rolePermission.create({
        data: { roleId: role.id, permissionId: permId, dataScope: item.dataScope }
      });
    }
    // Bump tokenVersion for users on this role so permission changes apply immediately
    await tx.user.updateMany({
      where: { role: role.name },
      data: { tokenVersion: { increment: 1 } }
    });
  });

  invalidateRbacCache();
  await recordAudit(req.user.id, 'RBAC_PERMISSIONS_UPDATED', 'Role', role.id, `Updated ${parsed.data.permissions.length} permissions on ${role.name}`);
  res.json({ status: 'updated', roleId: role.id, count: parsed.data.permissions.length });
});

// List users scoped by company
router.get('/users', auth(), requirePermission('user_management', 'VIEW'), async (req, res) => {
  const { search, role, department, status } = req.query;
  const companyFilter = req.authScope === 'GLOBAL' ? {} : { companyId: req.user.companyId || 'default' };
  const users = await prisma.user.findMany({
    where: {
      ...companyFilter,
      ...(role && role !== 'ALL' ? { role: String(role) } : {}),
      ...(department && department !== 'ALL' ? { department: String(department) } : {}),
      ...(status && status !== 'ALL' ? { status: String(status) } : {})
    },
    select: {
      id: true, name: true, email: true, phone: true, role: true, roleId: true,
      status: true, companyId: true, teamId: true, department: true, designation: true,
      assignedLocation: true, managerId: true, lastLoginAt: true, createdAt: true,
      projectAccess: { include: { project: { select: { id: true, name: true, projectNumber: true } } } }
    },
    orderBy: { createdAt: 'desc' }
  });
  const q = String(search || '').trim().toLowerCase();
  const filtered = q
    ? users.filter((u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      )
    : users;
  res.json(filtered);
});

// Create user with role & optional project assignments
router.post('/users', auth(), requirePermission('user_management', 'CREATE'), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    password: z.string().min(6).default('Password123!'),
    phone: z.string().optional(),
    role: z.string().default('SALES_EXECUTIVE'),
    department: z.string().optional(),
    designation: z.string().optional(),
    teamId: z.string().optional(),
    assignedLocation: z.string().optional(),
    companyId: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid user details' });

  if (parsed.data.role === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ message: 'Only SUPER_ADMIN can create SUPER_ADMIN accounts' });
  }

  const emailNorm = parsed.data.email.trim().toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email: emailNorm } });
  if (exists) return res.status(409).json({ message: 'Email already registered' });

  const targetCompanyId = req.authScope === 'GLOBAL' && parsed.data.companyId
    ? parsed.data.companyId
    : (req.user.companyId || 'default');

  const roleRecord = await prisma.role.findUnique({ where: { name: parsed.data.role } });
  const hash = await bcrypt.hash(parsed.data.password, 10);

  const created = await prisma.user.create({
    data: {
      name: parsed.data.name.trim(),
      email: emailNorm,
      passwordHash: hash,
      phone: parsed.data.phone || null,
      role: parsed.data.role,
      roleId: roleRecord?.id || null,
      department: parsed.data.department || null,
      designation: parsed.data.designation || null,
      teamId: parsed.data.teamId || null,
      assignedLocation: parsed.data.assignedLocation || null,
      companyId: targetCompanyId,
      status: 'ACTIVE'
    },
    select: { id: true, name: true, email: true, role: true, status: true, companyId: true, department: true }
  });

  await recordAudit(req.user.id, 'RBAC_USER_CREATED', 'User', created.id, `Created ${created.email} as ${created.role}`);
  res.status(201).json(created);
});

// Update user role, status, department, team, password (enforces company boundary & prevents privilege escalation)
router.patch('/users/:id', auth(), requirePermission('user_management', 'EDIT'), async (req, res) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ message: 'User not found' });
  if (req.authScope !== 'GLOBAL' && target.companyId !== (req.user.companyId || 'default')) {
    return res.status(404).json({ message: 'User not found' });
  }

  const { role, status, department, teamId, managerId, assignedLocation, password, name } = req.body || {};
  if (role === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ message: 'Only SUPER_ADMIN can assign SUPER_ADMIN role' });
  }
  if (target.id === req.user.id && role && role !== req.user.role) {
    return res.status(403).json({ message: 'Users cannot modify their own role' });
  }

  let roleIdUpdate = undefined;
  if (role) {
    const rRec = await prisma.role.findUnique({ where: { name: role } });
    if (!rRec) return res.status(400).json({ message: `Unknown role: ${role}` });
    roleIdUpdate = rRec.id;
  }

  const shouldRevokeSessions = Boolean((role && role !== target.role) || (status && status !== 'ACTIVE') || password);
  const passwordHash = password ? await bcrypt.hash(String(password), 10) : undefined;

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: {
      ...(name ? { name: String(name).trim() } : {}),
      ...(role ? { role, roleId: roleIdUpdate } : {}),
      ...(status ? { status } : {}),
      ...(department !== undefined ? { department } : {}),
      ...(teamId !== undefined ? { teamId } : {}),
      ...(managerId !== undefined ? { managerId } : {}),
      ...(assignedLocation !== undefined ? { assignedLocation } : {}),
      ...(passwordHash ? { passwordHash } : {}),
      ...(shouldRevokeSessions ? { tokenVersion: { increment: 1 } } : {})
    },
    select: { id: true, name: true, email: true, role: true, status: true, department: true, teamId: true, companyId: true }
  });

  if (shouldRevokeSessions) {
    await prisma.userSession.updateMany({ where: { userId: target.id, sessionStatus: 'ACTIVE' }, data: { sessionStatus: 'REVOKED' } });
  }
  await recordAudit(req.user.id, 'RBAC_USER_UPDATED', 'User', target.id, `Updated user ${target.email} (role=${updated.role}, status=${updated.status})`);
  res.json(updated);
});

// Revoke all active sessions for a user immediately
router.post('/users/:id/revoke-sessions', auth(), requirePermission('user_management', 'MANAGE'), async (req, res) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ message: 'User not found' });
  if (req.authScope !== 'GLOBAL' && target.companyId !== (req.user.companyId || 'default')) {
    return res.status(404).json({ message: 'User not found' });
  }
  await prisma.$transaction([
    prisma.user.update({ where: { id: target.id }, data: { tokenVersion: { increment: 1 } } }),
    prisma.userSession.updateMany({ where: { userId: target.id, sessionStatus: 'ACTIVE' }, data: { sessionStatus: 'REVOKED' } })
  ]);
  await recordAudit(req.user.id, 'RBAC_SESSIONS_REVOKED', 'User', target.id, `Revoked all active sessions for ${target.email}`);
  res.json({ status: 'revoked', userId: target.id });
});

// Assign projects to a user
router.post('/users/:id/projects', auth(), requirePermission('user_management', 'ASSIGN'), async (req, res) => {
  const schema = z.object({
    projectIds: z.array(z.string()),
    assignmentType: z.string().default('MEMBER')
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid project assignment payload' });

  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ message: 'User not found' });

  await prisma.$transaction(async (tx) => {
    await tx.userProject.deleteMany({ where: { userId: target.id } });
    for (const pid of parsed.data.projectIds) {
      await tx.userProject.create({
        data: { userId: target.id, projectId: pid, assignmentType: parsed.data.assignmentType }
      });
    }
  });
  await recordAudit(req.user.id, 'RBAC_PROJECTS_ASSIGNED', 'User', target.id, `Assigned ${parsed.data.projectIds.length} project(s)`);
  res.json({ status: 'assigned', projectIds: parsed.data.projectIds });
});

export default router;
