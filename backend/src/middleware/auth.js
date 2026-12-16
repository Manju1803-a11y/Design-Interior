import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import {
  checkUserPermission,
  buildProjectScopeWhere,
  getUserPermissions,
  serializePermissionsMap
} from '../services/rbacService.js';

const prisma = new PrismaClient();

export const JWT_SECRET = (() => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 24) {
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('[FATAL] JWT_SECRET environment variable (minimum 24 characters) must be configured in production.');
  }
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  console.warn('[auth] Development mode: JWT_SECRET not set; using ephemeral dev secret.');
  return generated;
})();

export function issueAuthToken(user, rememberMe = false) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      companyId: user.companyId || 'default',
      tv: user.tokenVersion || 1
    },
    JWT_SECRET,
    { expiresIn: rememberMe ? '7d' : '24h' }
  );
}

export function auth(requiredRoles = []) {
  return async (req, res, next) => {
    try {
      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return res.status(401).json({ message: 'Authentication required' });
      const payload = jwt.verify(token, JWT_SECRET);
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          roleId: true,
          status: true,
          companyId: true,
          teamId: true,
          department: true,
          managerId: true,
          assignedLocation: true,
          tokenVersion: true,
          phone: true,
          city: true,
          company: true,
          lastLoginAt: true
        }
      });
      if (!user || user.status !== 'ACTIVE') {
        return res.status(401).json({ message: 'Account is inactive, suspended, or invalid' });
      }
      if (payload.tv !== undefined && payload.tv !== user.tokenVersion) {
        return res.status(401).json({ message: 'Session revoked or role updated. Please sign in again.' });
      }
      if (requiredRoles.length && !requiredRoles.includes(user.role)) {
        const implied =
          (user.role === 'SUPER_ADMIN' && (requiredRoles.includes('ADMIN') || requiredRoles.includes('BUSINESS_ADMIN'))) ||
          (user.role === 'BUSINESS_ADMIN' && requiredRoles.includes('ADMIN')) ||
          (user.role === 'ADMIN' && requiredRoles.includes('BUSINESS_ADMIN')) ||
          ((user.role === 'ARCHITECT' || user.role === 'INTERIOR_DESIGNER') && requiredRoles.includes('DESIGNER')) ||
          (user.role === 'CLIENT' && requiredRoles.includes('CUSTOMER')) ||
          (user.role === 'PROCUREMENT_MANAGER' && requiredRoles.includes('PROCUREMENT')) ||
          (user.role === 'PROCUREMENT' && requiredRoles.includes('PROCUREMENT_MANAGER')) ||
          (user.role === 'FINANCE_MANAGER' && requiredRoles.includes('FINANCE')) ||
          (user.role === 'FINANCE' && requiredRoles.includes('FINANCE_MANAGER'));
        if (!implied) {
          return res.status(403).json({ message: 'Insufficient permissions for this action' });
        }
      }
      req.user = user;
      next();
    } catch {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }
  };
}

export function requirePermission(moduleName, actionName = 'VIEW') {
  return async (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Authentication required' });
    const { allowed, scope } = await checkUserPermission(req.user, moduleName, actionName);
    if (!allowed) {
      return res.status(403).json({
        message: `Access denied: missing permission ${moduleName}.${actionName.toLowerCase()}`
      });
    }
    req.authScope = scope;
    next();
  };
}

export async function loadUserPermissionsPayload(user) {
  const permMap = await getUserPermissions(user);
  return serializePermissionsMap(permMap);
}

export async function recordAudit(userId, action, entity, entityId = null, details = '') {
  try {
    await prisma.auditLog.create({
      data: { userId, action, entity, entityId, details }
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err.message);
  }
}

export async function accessibleProject(projectId, user, moduleName = 'projects', actionName = 'VIEW') {
  const { allowed, scope } = await checkUserPermission(user, moduleName, actionName);
  if (!allowed) return null;
  const scopeWhere = buildProjectScopeWhere(user, scope);
  return prisma.project.findFirst({
    where: {
      id: projectId,
      ...scopeWhere
    }
  });
}
