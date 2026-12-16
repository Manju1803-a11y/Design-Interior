import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = 'http://localhost:4000';

async function req(path, options = {}, token = null) {
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, headers: res.headers, body };
}

async function login(email, portal = 'admin') {
  const res = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Password123!', portal })
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body;
}

test('DEZINE STREET RBAC, Data Isolation & Security Penetration Suite', async (t) => {
  const uniq = Date.now();
  const adminLogin = await login('admin@example.com', 'admin');
  const adminToken = adminLogin.token;

  // Provision staging RBAC test users via /api/rbac/users
  const createStaff = async (name, emailPrefix, role, extra = {}) => {
    const email = `${emailPrefix}.${uniq}@example.com`;
    const r = await req('/api/rbac/users', {
      method: 'POST',
      body: JSON.stringify({ name, email, password: 'Password123!', role, ...extra })
    }, adminToken);
    assert.equal(r.status, 201, `Failed creating ${role}: ${JSON.stringify(r.body)}`);
    const authData = await login(email, 'admin');
    return { user: r.body, token: authData.token, permissions: authData.permissions };
  };

  const salesA = await createStaff('Sales Exec A', 'salesa', 'SALES_EXECUTIVE', { department: 'Sales' });
  const salesB = await createStaff('Sales Exec B', 'salesb', 'SALES_EXECUTIVE', { department: 'Sales' });
  const architect = await createStaff('Architect R', 'arch', 'ARCHITECT', { department: 'Design' });
  const supervisor = await createStaff('Supervisor S', 'sup', 'SITE_SUPERVISOR', { department: 'Execution' });
  const financeMgr = await createStaff('Finance Mgr F', 'finmgr', 'FINANCE_MANAGER', { department: 'Finance' });
  const hrMgr = await createStaff('HR Mgr H', 'hrmgr', 'HR_MANAGER', { department: 'HR' });
  const bizAdmin = await createStaff('Business Admin B', 'biz', 'BUSINESS_ADMIN', { department: 'Admin' });
  const tenantBAdmin = await createStaff('Tenant B Admin', 'tenantb', 'BUSINESS_ADMIN', { companyId: `tenant_b_${uniq}` });

  // Fetch existing projects so we can assign Project 0 to Architect & Supervisor, leaving Project 1 unassigned
  const allProjectsRes = await req('/api/projects', {}, adminToken);
  assert.equal(allProjectsRes.status, 200);
  assert.ok(allProjectsRes.body.length >= 2, 'Need at least 2 seeded projects for isolation test');
  const assignedProj = allProjectsRes.body[0];
  const unassignedProj = allProjectsRes.body[1];

  await req(`/api/rbac/users/${architect.user.id}/projects`, {
    method: 'POST',
    body: JSON.stringify({ projectIds: [assignedProj.id], assignmentType: 'DESIGNER' })
  }, adminToken);

  await req(`/api/rbac/users/${supervisor.user.id}/projects`, {
    method: 'POST',
    body: JSON.stringify({ projectIds: [assignedProj.id], assignmentType: 'SUPERVISOR' })
  }, adminToken);

  await t.test('RBAC-001: Super Admin accesses RBAC roles, permissions & users', async () => {
    const roles = await req('/api/rbac/roles', {}, adminToken);
    assert.equal(roles.status, 200);
    assert.ok(roles.body.some((r) => r.name === 'SUPER_ADMIN'));
    assert.ok(roles.body.some((r) => r.name === 'ARCHITECT'));
    assert.ok(roles.body.some((r) => r.name === 'HR_MANAGER'));
    assert.ok(roles.body.some((r) => r.name === 'THREE_D_VISUALIZER'));
  });

  await t.test('RBAC-002 & RBAC-003: Sales Executive A only sees own/assigned leads and cannot access Sales B private leads', async () => {
    const lA = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: `Lead For A ${uniq}`, email: `leada.${uniq}@example.com`, phone: `91111${String(uniq).slice(-5)}`, budget: 2500000 })
    }, salesA.token);
    assert.equal(lA.status, 201);

    const lB = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: `Lead For B ${uniq}`, email: `leadb.${uniq}@example.com`, phone: `92222${String(uniq).slice(-5)}`, budget: 3500000 })
    }, salesB.token);
    assert.equal(lB.status, 201);

    const listA = await req('/api/crm/leads', {}, salesA.token);
    assert.equal(listA.status, 200);
    assert.ok(listA.body.some((l) => l.id === lA.body.id));
    assert.ok(!listA.body.some((l) => l.id === lB.body.id), 'Sales A must NOT see Sales B private lead');

    // Direct IDOR attempt by Sales A to edit Sales B's lead -> 404
    const idorPatch = await req(`/api/crm/leads/${lB.body.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ stage: 'QUALIFIED' })
    }, salesA.token);
    assert.equal(idorPatch.status, 404);
  });

  await t.test('RBAC-004 & RBAC-005: Architect & Site Supervisor only retrieve assigned projects', async () => {
    const archList = await req('/api/projects', {}, architect.token);
    assert.equal(archList.status, 200);
    assert.ok(archList.body.some((p) => p.id === assignedProj.id));
    assert.ok(!archList.body.some((p) => p.id === unassignedProj.id), 'Architect must NOT see unassigned project');

    const archUnassigned = await req(`/api/projects/${unassignedProj.id}`, {}, architect.token);
    assert.equal(archUnassigned.status, 404);

    const supList = await req('/api/projects', {}, supervisor.token);
    assert.equal(supList.status, 200);
    assert.ok(supList.body.some((p) => p.id === assignedProj.id));
    assert.ok(!supList.body.some((p) => p.id === unassignedProj.id), 'Site Supervisor must NOT see unassigned project');
  });

  await t.test('RBAC-006 & RBAC-007: Finance vs HR vs CRM strict module isolation', async () => {
    // Finance can access finance summary, blocked from CRM leads & Labour attendance
    const finOk = await req('/api/finance/summary', {}, financeMgr.token);
    assert.equal(finOk.status, 200);
    const finCrm = await req('/api/crm/leads', {}, financeMgr.token);
    assert.equal(finCrm.status, 403);

    // HR can access labour workers & employees, blocked from CRM leads & Finance summary
    const hrLab = await req('/api/labour/workers', {}, hrMgr.token);
    assert.equal(hrLab.status, 200);
    const hrCrm = await req('/api/crm/leads', {}, hrMgr.token);
    assert.equal(hrCrm.status, 403);
    const hrFin = await req('/api/finance/summary', {}, hrMgr.token);
    assert.equal(hrFin.status, 403);

    // Sales cannot access Finance or User Management
    const salesFin = await req('/api/finance/summary', {}, salesA.token);
    assert.equal(salesFin.status, 403);
    const salesUsers = await req('/api/rbac/users', {}, salesA.token);
    assert.equal(salesUsers.status, 403);
  });

  await t.test('RBAC-009 & RBAC-010: Privilege escalation & direct unauthorized API blocked', async () => {
    // Sales trying to promote self via /api/rbac/users/:id -> 403
    const selfEsc = await req(`/api/rbac/users/${salesA.user.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'SUPER_ADMIN' })
    }, salesA.token);
    assert.equal(selfEsc.status, 403);

    // Business Admin trying to create SUPER_ADMIN -> 403
    const bizEsc = await req('/api/rbac/users', {
      method: 'POST',
      body: JSON.stringify({ name: 'Fake SA', email: `fakesa.${uniq}@example.com`, role: 'SUPER_ADMIN' })
    }, bizAdmin.token);
    assert.equal(bizEsc.status, 403);

    // Profile update ignores injected role/companyId
    await req('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify({ name: 'Sales Exec A', role: 'SUPER_ADMIN', companyId: 'hacked' })
    }, salesA.token);
    const meAfter = await req('/api/auth/me', {}, salesA.token);
    assert.equal(meAfter.body.user.role, 'SALES_EXECUTIVE');
  });

  await t.test('RBAC-011 & RBAC-012: Dashboard data isolation & unauthorized Excel export blocked', async () => {
    const archDash = await req('/api/dashboard', {}, architect.token);
    assert.equal(archDash.status, 200);
    assert.equal(archDash.body.metrics.leads, 0, 'Architect dashboard must not leak CRM lead counts');
    assert.equal(archDash.body.projects.length, 1, 'Architect dashboard only returns assigned project');
    assert.equal(archDash.body.auditLogs.length, 0, 'Architect must not receive system audit logs');

    const archExport = await req(`/api/projects/${unassignedProj.id}/export/excel`, { method: 'POST' }, architect.token);
    assert.equal(archExport.status, 403);
  });

  await t.test('RBAC-013: Session revocation immediately invalidates old JWT', async () => {
    const rev = await req(`/api/rbac/users/${salesB.user.id}/revoke-sessions`, { method: 'POST', body: '{}' }, adminToken);
    assert.equal(rev.status, 200);
    const oldTokCheck = await req('/api/crm/leads', {}, salesB.token);
    assert.equal(oldTokCheck.status, 401);
  });

  await t.test('RBAC-014 & RBAC-015: Company/tenant boundary & custom role creation', async () => {
    const tenantUsers = await req('/api/rbac/users', {}, tenantBAdmin.token);
    assert.equal(tenantUsers.status, 200);
    assert.ok(!tenantUsers.body.some((u) => u.email === 'admin@example.com'), 'Tenant B admin must not see default company users');

    const customRole = await req('/api/rbac/roles', {
      method: 'POST',
      body: JSON.stringify({ name: `STUDIO_LEAD_${uniq}`, displayName: 'Studio Lead' })
    }, adminToken);
    assert.equal(customRole.status, 201);
  });
});
