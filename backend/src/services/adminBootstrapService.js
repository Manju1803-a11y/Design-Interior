import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { parseBooleanEnv } from '../config/env.js';

const defaultPrisma = new PrismaClient();

export const MIN_ADMIN_PASSWORD_LENGTH = 12;

export function validateBootstrapPassword(password) {
  const pwd = String(password || '');
  if (pwd.length < MIN_ADMIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `ADMIN_BOOTSTRAP_PASSWORD must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters long.`
    };
  }
  if (!/[A-Z]/.test(pwd) || !/[a-z]/.test(pwd) || !/[0-9]/.test(pwd) || !/[^A-Za-z0-9]/.test(pwd)) {
    return {
      valid: false,
      error:
        'ADMIN_BOOTSTRAP_PASSWORD must include at least one uppercase letter, one lowercase letter, one number, and one special character.'
    };
  }
  return { valid: true };
}

export function validateBootstrapEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { valid: false, error: 'ADMIN_BOOTSTRAP_EMAIL must be a valid email address.' };
  }
  return { valid: true, email: normalized };
}

/**
 * Controlled, idempotent initial SUPER_ADMIN provisioning.
 * - Runs ONLY when ENABLE_ADMIN_BOOTSTRAP=true (or forceEnabled=true from CLI).
 * - Never overwrites an existing admin password.
 * - Never creates duplicate accounts.
 * - Never logs passwords or password hashes.
 */
export async function runAdminBootstrap({
  env = process.env,
  prisma = defaultPrisma,
  forceEnabled = false
} = {}) {
  const enabled = forceEnabled || parseBooleanEnv(env.ENABLE_ADMIN_BOOTSTRAP, false);
  if (!enabled) {
    return { status: 'skipped', reason: 'disabled' };
  }

  const emailCheck = validateBootstrapEmail(env.ADMIN_BOOTSTRAP_EMAIL);
  if (!emailCheck.valid) {
    console.error(`[bootstrap] Aborted: ${emailCheck.error}`);
    return { status: 'error', error: emailCheck.error };
  }

  const passwordCheck = validateBootstrapPassword(env.ADMIN_BOOTSTRAP_PASSWORD);
  if (!passwordCheck.valid) {
    console.error(`[bootstrap] Aborted: ${passwordCheck.error}`);
    return { status: 'error', error: passwordCheck.error };
  }

  const email = emailCheck.email;
  const name = String(env.ADMIN_BOOTSTRAP_NAME || 'Studio Super Administrator').trim() || 'Studio Super Administrator';

  // 1. Check if this email already exists (never overwrite existing user or password)
  const existingByEmail = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, status: true }
  });
  if (existingByEmail) {
    console.log(`[bootstrap] Skipped: Account for ${email} already exists (role=${existingByEmail.role}). Existing password preserved.`);
    return { status: 'skipped', reason: 'account_exists', userId: existingByEmail.id, email: existingByEmail.email };
  }

  // 2. Check if an active SUPER_ADMIN already exists (prevent unnecessary duplicate super admins)
  const existingSuperAdmin = await prisma.user.findFirst({
    where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
    select: { id: true, email: true }
  });
  if (existingSuperAdmin) {
    console.log('[bootstrap] Skipped: An active SUPER_ADMIN account already exists. Remove ENABLE_ADMIN_BOOTSTRAP from environment variables.');
    return { status: 'skipped', reason: 'super_admin_exists', userId: existingSuperAdmin.id };
  }

  // 3. Provision initial active SUPER_ADMIN with bcrypt cost 12
  const passwordHash = await bcrypt.hash(String(env.ADMIN_BOOTSTRAP_PASSWORD), 12);
  const superAdminRole = await prisma.role.findUnique({ where: { name: 'SUPER_ADMIN' } }).catch(() => null);
  const emp001Taken = await prisma.user.findFirst({ where: { employeeCode: 'EMP-001' }, select: { id: true } });

  const created = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: 'SUPER_ADMIN',
      roleId: superAdminRole?.id || null,
      status: 'ACTIVE',
      company: 'DEZINE STREET Studio LLP',
      department: 'Executive',
      designation: 'Super Administrator',
      employeeCode: emp001Taken ? null : 'EMP-001'
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      employeeCode: true
    }
  });

  console.log(
    `[bootstrap] Initial SUPER_ADMIN provisioned (${created.email}${created.employeeCode ? `, ${created.employeeCode}` : ''}). IMPORTANT: Set ENABLE_ADMIN_BOOTSTRAP=false and remove ADMIN_BOOTSTRAP_PASSWORD from Render Environment Variables.`
  );

  return { status: 'created', user: created };
}
