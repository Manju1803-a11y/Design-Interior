import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import {
  runAdminBootstrap,
  validateBootstrapEmail,
  validateBootstrapPassword
} from '../src/services/adminBootstrapService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.join(__dirname, '..');
const prisma = new PrismaClient();

const TEST_JWT_SECRET = 'admin_auth_qa_jwt_secret_2026_very_secure_32_chars';
const STRONG_PWD = 'StudioAdmin#2026!';

test('BOOT-01: Bootstrap rejects invalid email and weak passwords', async () => {
  assert.equal(validateBootstrapEmail('not-an-email').valid, false);
  assert.equal(validateBootstrapPassword('short').valid, false);
  assert.equal(validateBootstrapPassword('alllowercase123!').valid, false);
  assert.equal(validateBootstrapPassword('NoSpecialChar123').valid, false);
  assert.equal(validateBootstrapPassword(STRONG_PWD).valid, true);

  const disabledRes = await runAdminBootstrap({
    env: { ENABLE_ADMIN_BOOTSTRAP: 'false', ADMIN_BOOTSTRAP_EMAIL: 'a@b.com', ADMIN_BOOTSTRAP_PASSWORD: STRONG_PWD }
  });
  assert.equal(disabledRes.status, 'skipped');
  assert.equal(disabledRes.reason, 'disabled');
});

test('BOOT-02: Bootstrap provisions initial SUPER_ADMIN once and never duplicates or overwrites', async () => {
  const createdUsers = [];
  const fakePrisma = {
    user: {
      findUnique: async ({ where }) => createdUsers.find((u) => u.email === where.email) || null,
      findFirst: async ({ where }) => {
        if (where.role) return createdUsers.find((u) => u.role === where.role && u.status === where.status) || null;
        if (where.employeeCode) return createdUsers.find((u) => u.employeeCode === where.employeeCode) || null;
        return null;
      },
      create: async ({ data }) => {
        const row = { id: `usr_${createdUsers.length + 1}`, ...data };
        createdUsers.push(row);
        return row;
      }
    },
    role: {
      findUnique: async () => ({ id: 'role_super_admin', name: 'SUPER_ADMIN' })
    }
  };

  const first = await runAdminBootstrap({
    env: {
      ENABLE_ADMIN_BOOTSTRAP: 'true',
      ADMIN_BOOTSTRAP_EMAIL: '  Chief.Admin@DezineStreet.in ',
      ADMIN_BOOTSTRAP_PASSWORD: STRONG_PWD,
      ADMIN_BOOTSTRAP_NAME: 'Chief Studio Admin'
    },
    prisma: fakePrisma
  });

  assert.equal(first.status, 'created');
  assert.equal(createdUsers.length, 1);
  assert.equal(createdUsers[0].email, 'chief.admin@dezinestreet.in');
  assert.equal(createdUsers[0].role, 'SUPER_ADMIN');
  assert.equal(createdUsers[0].status, 'ACTIVE');
  assert.notEqual(createdUsers[0].passwordHash, STRONG_PWD);
  assert.equal(await bcrypt.compare(STRONG_PWD, createdUsers[0].passwordHash), true);

  const originalHash = createdUsers[0].passwordHash;

  // Duplicate attempt with different password must be skipped and preserve original hash
  const second = await runAdminBootstrap({
    env: {
      ENABLE_ADMIN_BOOTSTRAP: 'true',
      ADMIN_BOOTSTRAP_EMAIL: 'chief.admin@dezinestreet.in',
      ADMIN_BOOTSTRAP_PASSWORD: 'AnotherStrong#Password99!'
    },
    prisma: fakePrisma
  });
  assert.equal(second.status, 'skipped');
  assert.equal(second.reason, 'account_exists');
  assert.equal(createdUsers.length, 1);
  assert.equal(createdUsers[0].passwordHash, originalHash);

  // Attempt to bootstrap a second different super admin must also be skipped
  const third = await runAdminBootstrap({
    env: {
      ENABLE_ADMIN_BOOTSTRAP: 'true',
      ADMIN_BOOTSTRAP_EMAIL: 'second.admin@dezinestreet.in',
      ADMIN_BOOTSTRAP_PASSWORD: STRONG_PWD
    },
    prisma: fakePrisma
  });
  assert.equal(third.status, 'skipped');
  assert.equal(third.reason, 'super_admin_exists');
  assert.equal(createdUsers.length, 1);
});

test('AUTH-E2E: Admin email, uppercase/spaces, Employee ID, inactive admin, customer portal block, JWT expiry/logout, and prod forgot-password', async () => {
  const stamp = Date.now();
  const activeEmail = `qa.superadmin.${stamp}@dezinestreet.test`;
  const activeEmpCode = `EMP-QA-${stamp}`;
  const inactiveEmail = `qa.inactive.${stamp}@dezinestreet.test`;
  const customerEmail = `qa.customer.${stamp}@dezinestreet.test`;
  const pwdHash = await bcrypt.hash(STRONG_PWD, 12);

  const activeAdmin = await prisma.user.create({
    data: {
      name: 'QA Super Admin',
      email: activeEmail,
      passwordHash: pwdHash,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      employeeCode: activeEmpCode
    }
  });
  const inactiveAdmin = await prisma.user.create({
    data: {
      name: 'QA Inactive Admin',
      email: inactiveEmail,
      passwordHash: pwdHash,
      role: 'ADMIN',
      status: 'INACTIVE'
    }
  });
  const customerUser = await prisma.user.create({
    data: {
      name: 'QA Customer',
      email: customerEmail,
      passwordHash: pwdHash,
      role: 'CUSTOMER',
      status: 'ACTIVE'
    }
  });

  const port = 4205;
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      JWT_SECRET: TEST_JWT_SECRET,
      ENABLE_DEMO_SEED: 'false',
      ENABLE_ADMIN_BOOTSTRAP: 'false',
      ALLOW_SQLITE_PROD: 'true',
      LOGIN_RATE_LIMIT_MAX: '100',
      SMTP_HOST: '',
      RESEND_API_KEY: '',
      SENDGRID_API_KEY: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  try {
    assert.equal(ready, true, 'Production test server failed to start');

    const postLogin = (body) =>
      fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

    // 1. Empty email / empty password -> 400
    assert.equal((await postLogin({ email: '', password: STRONG_PWD, portal: 'admin' })).status, 400);
    assert.equal((await postLogin({ email: activeEmail, password: '', portal: 'admin' })).status, 400);

    // 2. Invalid email & invalid password -> 401
    assert.equal((await postLogin({ email: 'nobody@dezinestreet.test', password: STRONG_PWD, portal: 'admin' })).status, 401);
    assert.equal((await postLogin({ email: activeEmail, password: 'WrongPassword#99', portal: 'admin' })).status, 401);

    // 3. Valid admin email with leading/trailing spaces & uppercase -> 200
    const normalizedLogin = await postLogin({
      email: `  ${activeEmail.toUpperCase()}  `,
      password: STRONG_PWD,
      portal: 'admin'
    });
    assert.equal(normalizedLogin.status, 200);
    const loginJson = await normalizedLogin.json();
    assert.ok(loginJson.token);
    assert.equal(loginJson.user.role, 'SUPER_ADMIN');
    assert.equal(loginJson.user.passwordHash, undefined);

    // 4. Valid Employee ID login -> 200
    const empLogin = await postLogin({
      email: activeEmpCode.toLowerCase(),
      password: STRONG_PWD,
      portal: 'admin'
    });
    assert.equal(empLogin.status, 200);

    // 5. Inactive admin -> 403
    const inactiveRes = await postLogin({ email: inactiveEmail, password: STRONG_PWD, portal: 'admin' });
    assert.equal(inactiveRes.status, 403);

    // 6. Customer denied admin portal -> 403, allowed customer portal -> 200, denied RBAC admin endpoint -> 403
    const custAdminRes = await postLogin({ email: customerEmail, password: STRONG_PWD, portal: 'admin' });
    assert.equal(custAdminRes.status, 403);
    const custPortalRes = await postLogin({ email: customerEmail, password: STRONG_PWD, portal: 'customer' });
    assert.equal(custPortalRes.status, 200);
    const custJson = await custPortalRes.json();
    const custRbacRes = await fetch(`${baseUrl}/api/rbac/roles`, {
      headers: { Authorization: `Bearer ${custJson.token}` }
    });
    assert.equal(custRbacRes.status, 403);

    // 7. Super Admin accesses /api/auth/me and /api/rbac/roles -> 200
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${loginJson.token}` }
    });
    assert.equal(meRes.status, 200);
    const adminRbacRes = await fetch(`${baseUrl}/api/rbac/roles`, {
      headers: { Authorization: `Bearer ${loginJson.token}` }
    });
    assert.equal(adminRbacRes.status, 200);

    // 8. Invalid JWT & Expired JWT -> 401
    const invalidJwtRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer not.a.valid.jwt' }
    });
    assert.equal(invalidJwtRes.status, 401);
    const expiredJwt = jwt.sign(
      { sub: activeAdmin.id, role: 'SUPER_ADMIN', companyId: 'default', tv: 1 },
      TEST_JWT_SECRET,
      { expiresIn: -10 }
    );
    const expiredJwtRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${expiredJwt}` }
    });
    assert.equal(expiredJwtRes.status, 401);

    // 9. Logout revokes session token immediately
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${loginJson.token}` }
    });
    assert.equal(logoutRes.status, 200);
    const revokedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${loginJson.token}` }
    });
    assert.equal(revokedRes.status, 401);

    // 10. Forgot password in production without SMTP configured returns 503 (never fakes delivery)
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: activeEmail })
    });
    assert.equal(forgotRes.status, 503);
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    await prisma.user.deleteMany({
      where: { id: { in: [activeAdmin.id, inactiveAdmin.id, customerUser.id] } }
    });
    await prisma.$disconnect();
  }
});
