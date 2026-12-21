import { prisma } from '../utils/roles.js';

export const RBAC_MODULES = [
  'dashboard',
  'analytics',
  'leads',
  'followups',
  'site_visits',
  'customers',
  'properties',
  'projects',
  'tasks',
  'two_d_planner',
  'three_d_visualization',
  'design_approvals',
  'labour',
  'attendance',
  'procurement',
  'inventory',
  'vendors',
  'finance',
  'invoices',
  'payments',
  'expenses',
  'reports',
  'documents',
  'user_management',
  'role_management',
  'settings'
];

export const RBAC_ACTIONS = ['VIEW', 'CREATE', 'EDIT', 'DELETE', 'APPROVE', 'EXPORT', 'ASSIGN', 'MANAGE'];
export const DATA_SCOPES = ['OWN', 'ASSIGNED', 'TEAM', 'PROJECT', 'DEPARTMENT', 'COMPANY', 'GLOBAL'];

const ALL_ACTIONS = ['VIEW', 'CREATE', 'EDIT', 'DELETE', 'APPROVE', 'EXPORT', 'ASSIGN', 'MANAGE'];

function expandRole(entries, defaultScope = 'COMPANY') {
  const out = [];
  for (const [module, actions, scope] of entries) {
    for (const action of actions) {
      out.push({ module, action, dataScope: scope || defaultScope });
    }
  }
  return out;
}

export const BASELINE_ROLES = [
  {
    name: 'SUPER_ADMIN',
    displayName: 'Super Administrator',
    description: 'Unrestricted global system & multi-company administration',
    permissions: expandRole(RBAC_MODULES.map((m) => [m, ALL_ACTIONS, 'GLOBAL']), 'GLOBAL')
  },
  {
    name: 'BUSINESS_ADMIN',
    displayName: 'Business Admin',
    description: 'Company-wide administration across all studio & ERP modules',
    permissions: expandRole(RBAC_MODULES.map((m) => [m, ALL_ACTIONS, 'COMPANY']), 'COMPANY')
  },
  {
    name: 'ADMIN',
    displayName: 'Administrator',
    description: 'Company-wide administration (legacy ADMIN alias)',
    permissions: expandRole(RBAC_MODULES.map((m) => [m, ALL_ACTIONS, 'COMPANY']), 'COMPANY')
  },
  {
    name: 'STUDIO_MANAGER',
    displayName: 'Studio Manager',
    description: 'Manages studio teams, leads, design approvals & project delivery',
    permissions: expandRole([
      ['dashboard', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['analytics', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['leads', ['VIEW', 'CREATE', 'EDIT', 'DELETE', 'ASSIGN', 'EXPORT'], 'COMPANY'],
      ['followups', ['VIEW', 'CREATE', 'EDIT'], 'COMPANY'],
      ['site_visits', ['VIEW', 'CREATE', 'EDIT', 'ASSIGN'], 'COMPANY'],
      ['customers', ['VIEW', 'CREATE', 'EDIT'], 'COMPANY'],
      ['properties', ['VIEW', 'CREATE', 'EDIT'], 'COMPANY'],
      ['projects', ['VIEW', 'CREATE', 'EDIT', 'ASSIGN', 'EXPORT'], 'TEAM'],
      ['tasks', ['VIEW', 'CREATE', 'EDIT', 'ASSIGN'], 'TEAM'],
      ['two_d_planner', ['VIEW', 'EDIT'], 'TEAM'],
      ['three_d_visualization', ['VIEW', 'EDIT'], 'TEAM'],
      ['design_approvals', ['VIEW', 'APPROVE'], 'TEAM'],
      ['reports', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['documents', ['VIEW', 'CREATE'], 'TEAM']
    ])
  },
  {
    name: 'SALES_EXECUTIVE',
    displayName: 'Sales Executive',
    description: 'Scoped to assigned/own CRM leads, follow-ups, site visits & assigned customers',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['analytics', ['VIEW'], 'ASSIGNED'],
      ['leads', ['VIEW', 'CREATE', 'EDIT', 'DELETE', 'ASSIGN'], 'ASSIGNED'],
      ['followups', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['site_visits', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['customers', ['VIEW', 'CREATE'], 'ASSIGNED'],
      ['properties', ['VIEW', 'CREATE'], 'ASSIGNED'],
      ['reports', ['VIEW'], 'OWN']
    ])
  },
  {
    name: 'ARCHITECT',
    displayName: 'Architect',
    description: 'Scoped to assigned projects, properties, 2D/3D design & approvals',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['projects', ['VIEW', 'EDIT'], 'ASSIGNED'],
      ['properties', ['VIEW'], 'PROJECT'],
      ['tasks', ['VIEW', 'CREATE', 'EDIT'], 'PROJECT'],
      ['two_d_planner', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['three_d_visualization', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['design_approvals', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['documents', ['VIEW', 'CREATE'], 'PROJECT']
    ])
  },
  {
    name: 'INTERIOR_DESIGNER',
    displayName: 'Interior Designer',
    description: 'Scoped to assigned projects, 2D/3D studio, design approvals & material specs',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['projects', ['VIEW', 'EDIT'], 'ASSIGNED'],
      ['properties', ['VIEW'], 'PROJECT'],
      ['tasks', ['VIEW', 'CREATE', 'EDIT'], 'PROJECT'],
      ['two_d_planner', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['three_d_visualization', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['design_approvals', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['procurement', ['VIEW'], 'PROJECT'],
      ['documents', ['VIEW', 'CREATE'], 'PROJECT']
    ])
  },
  {
    name: 'DESIGNER',
    displayName: 'Designer',
    description: 'Scoped to assigned projects, 2D/3D studio & design approvals',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['projects', ['VIEW', 'EDIT'], 'ASSIGNED'],
      ['properties', ['VIEW'], 'PROJECT'],
      ['tasks', ['VIEW', 'CREATE', 'EDIT'], 'PROJECT'],
      ['two_d_planner', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['three_d_visualization', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['design_approvals', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['procurement', ['VIEW'], 'PROJECT'],
      ['documents', ['VIEW', 'CREATE'], 'PROJECT']
    ])
  },
  {
    name: 'THREE_D_VISUALIZER',
    displayName: '3D Visualizer',
    description: 'Scoped to assigned 3D visualization jobs and rendering uploads',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['projects', ['VIEW'], 'ASSIGNED'],
      ['three_d_visualization', ['VIEW', 'CREATE', 'EDIT'], 'ASSIGNED'],
      ['design_approvals', ['VIEW', 'CREATE'], 'ASSIGNED'],
      ['documents', ['VIEW', 'CREATE'], 'PROJECT']
    ])
  },
  {
    name: 'ESTIMATOR',
    displayName: 'Quantity Surveyor & Estimator',
    description: 'BOQ/BOM estimation, material pricing, project costing & proposals',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'COMPANY'],
      ['projects', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['two_d_planner', ['VIEW'], 'COMPANY'],
      ['three_d_visualization', ['VIEW'], 'COMPANY'],
      ['finance', ['VIEW', 'CREATE', 'EDIT', 'EXPORT'], 'COMPANY'],
      ['procurement', ['VIEW'], 'COMPANY'],
      ['reports', ['VIEW', 'EXPORT'], 'COMPANY']
    ])
  },
  {
    name: 'PROJECT_MANAGER',
    displayName: 'Project Manager',
    description: 'Scoped to assigned projects, tasks, site execution, approvals & requisitions',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['analytics', ['VIEW'], 'ASSIGNED'],
      ['projects', ['VIEW', 'CREATE', 'EDIT', 'ASSIGN', 'EXPORT'], 'ASSIGNED'],
      ['tasks', ['VIEW', 'CREATE', 'EDIT', 'ASSIGN'], 'PROJECT'],
      ['site_visits', ['VIEW', 'CREATE', 'EDIT'], 'PROJECT'],
      ['design_approvals', ['VIEW', 'APPROVE'], 'PROJECT'],
      ['labour', ['VIEW', 'ASSIGN'], 'PROJECT'],
      ['attendance', ['VIEW'], 'PROJECT'],
      ['procurement', ['VIEW', 'CREATE'], 'PROJECT'],
      ['expenses', ['VIEW', 'CREATE'], 'PROJECT'],
      ['documents', ['VIEW', 'CREATE'], 'PROJECT'],
      ['reports', ['VIEW'], 'PROJECT']
    ])
  },
  {
    name: 'SITE_SUPERVISOR',
    displayName: 'Site Supervisor',
    description: 'Scoped to assigned construction sites, DPR, quality checks, attendance & material requests',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['projects', ['VIEW'], 'ASSIGNED'],
      ['site_visits', ['VIEW', 'EDIT'], 'ASSIGNED'],
      ['tasks', ['VIEW', 'CREATE', 'EDIT'], 'PROJECT'],
      ['labour', ['VIEW'], 'PROJECT'],
      ['attendance', ['VIEW', 'CREATE', 'EDIT'], 'PROJECT'],
      ['procurement', ['VIEW', 'CREATE'], 'PROJECT'],
      ['documents', ['VIEW', 'CREATE'], 'PROJECT']
    ])
  },
  {
    name: 'PROCUREMENT_MANAGER',
    displayName: 'Procurement Manager',
    description: 'Vendors, suppliers, purchase requests, purchase orders & inventory control',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'COMPANY'],
      ['projects', ['VIEW'], 'COMPANY'],
      ['procurement', ['VIEW', 'CREATE', 'EDIT', 'APPROVE', 'EXPORT', 'MANAGE'], 'COMPANY'],
      ['inventory', ['VIEW', 'CREATE', 'EDIT', 'MANAGE'], 'COMPANY'],
      ['vendors', ['VIEW', 'CREATE', 'EDIT', 'MANAGE'], 'COMPANY'],
      ['documents', ['VIEW', 'CREATE'], 'COMPANY']
    ])
  },
  {
    name: 'PROCUREMENT',
    displayName: 'Procurement Officer',
    description: 'Vendors, suppliers, purchase orders & stock receipts',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'COMPANY'],
      ['projects', ['VIEW'], 'COMPANY'],
      ['procurement', ['VIEW', 'CREATE', 'EDIT', 'APPROVE'], 'COMPANY'],
      ['inventory', ['VIEW', 'CREATE', 'EDIT'], 'COMPANY'],
      ['vendors', ['VIEW', 'CREATE', 'EDIT'], 'COMPANY']
    ])
  },
  {
    name: 'STORE_MANAGER',
    displayName: 'Store & Inventory Manager',
    description: 'Inventory stock, GRNs, material issues & stock returns',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'COMPANY'],
      ['inventory', ['VIEW', 'CREATE', 'EDIT', 'MANAGE'], 'COMPANY'],
      ['procurement', ['VIEW', 'CREATE'], 'COMPANY'],
      ['vendors', ['VIEW'], 'COMPANY']
    ])
  },
  {
    name: 'FINANCE_MANAGER',
    displayName: 'Finance Manager',
    description: 'Project budgets, invoices, payments, expenses & financial reports',
    permissions: expandRole([
      ['dashboard', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['analytics', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['projects', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['finance', ['VIEW', 'CREATE', 'EDIT', 'APPROVE', 'EXPORT', 'MANAGE'], 'COMPANY'],
      ['invoices', ['VIEW', 'CREATE', 'EDIT', 'APPROVE', 'EXPORT'], 'COMPANY'],
      ['payments', ['VIEW', 'CREATE', 'EDIT', 'APPROVE'], 'COMPANY'],
      ['expenses', ['VIEW', 'CREATE', 'EDIT', 'APPROVE'], 'COMPANY'],
      ['reports', ['VIEW', 'EXPORT'], 'COMPANY']
    ])
  },
  {
    name: 'FINANCE',
    displayName: 'Finance Controller',
    description: 'Invoices, payments, expenses & project profitability',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'COMPANY'],
      ['projects', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['finance', ['VIEW', 'CREATE', 'EDIT', 'APPROVE', 'EXPORT'], 'COMPANY'],
      ['invoices', ['VIEW', 'CREATE', 'EDIT', 'APPROVE', 'EXPORT'], 'COMPANY'],
      ['payments', ['VIEW', 'CREATE', 'EDIT'], 'COMPANY'],
      ['expenses', ['VIEW', 'CREATE', 'EDIT', 'APPROVE'], 'COMPANY'],
      ['reports', ['VIEW', 'EXPORT'], 'COMPANY']
    ])
  },
  {
    name: 'ACCOUNTANT',
    displayName: 'Accountant',
    description: 'Invoices, receipts, expense logging & financial statements',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'COMPANY'],
      ['finance', ['VIEW', 'EXPORT'], 'COMPANY'],
      ['invoices', ['VIEW', 'CREATE', 'EDIT', 'EXPORT'], 'COMPANY'],
      ['payments', ['VIEW', 'CREATE'], 'COMPANY'],
      ['expenses', ['VIEW', 'CREATE'], 'COMPANY'],
      ['reports', ['VIEW', 'EXPORT'], 'COMPANY']
    ])
  },
  {
    name: 'HR_MANAGER',
    displayName: 'HR & Workforce Manager',
    description: 'Employees, workers, attendance & payroll records',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'COMPANY'],
      ['labour', ['VIEW', 'CREATE', 'EDIT', 'MANAGE'], 'COMPANY'],
      ['attendance', ['VIEW', 'CREATE', 'EDIT', 'APPROVE'], 'COMPANY'],
      ['user_management', ['VIEW'], 'COMPANY'],
      ['reports', ['VIEW'], 'COMPANY']
    ])
  },
  {
    name: 'LABOUR_MANAGER',
    displayName: 'Labour Manager',
    description: 'Skilled workers, attendance, project allocations & wage settlements',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'COMPANY'],
      ['labour', ['VIEW', 'CREATE', 'EDIT', 'ASSIGN', 'MANAGE'], 'COMPANY'],
      ['attendance', ['VIEW', 'CREATE', 'EDIT', 'APPROVE'], 'COMPANY'],
      ['payments', ['VIEW', 'CREATE'], 'COMPANY']
    ])
  },
  {
    name: 'CLIENT',
    displayName: 'Client',
    description: 'Scoped strictly to own properties, projects, approved designs & invoices',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'OWN'],
      ['properties', ['VIEW', 'CREATE', 'EDIT', 'DELETE'], 'OWN'],
      ['projects', ['VIEW', 'CREATE', 'EDIT'], 'OWN'],
      ['two_d_planner', ['VIEW'], 'OWN'],
      ['three_d_visualization', ['VIEW'], 'OWN'],
      ['design_approvals', ['VIEW', 'APPROVE'], 'OWN'],
      ['invoices', ['VIEW'], 'OWN'],
      ['payments', ['VIEW', 'CREATE'], 'OWN'],
      ['documents', ['VIEW', 'CREATE'], 'OWN']
    ])
  },
  {
    name: 'CUSTOMER',
    displayName: 'Customer',
    description: 'Client portal account scoped strictly to own residence & projects',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'OWN'],
      ['properties', ['VIEW', 'CREATE', 'EDIT', 'DELETE'], 'OWN'],
      ['projects', ['VIEW', 'CREATE', 'EDIT'], 'OWN'],
      ['two_d_planner', ['VIEW'], 'OWN'],
      ['three_d_visualization', ['VIEW'], 'OWN'],
      ['design_approvals', ['VIEW', 'APPROVE'], 'OWN'],
      ['invoices', ['VIEW'], 'OWN'],
      ['payments', ['VIEW', 'CREATE'], 'OWN'],
      ['documents', ['VIEW', 'CREATE'], 'OWN']
    ])
  },
  {
    name: 'CONTRACTOR',
    displayName: 'Site Contractor',
    description: 'Assigned execution tasks',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['tasks', ['VIEW', 'EDIT'], 'ASSIGNED']
    ])
  },
  {
    name: 'VENDOR',
    displayName: 'Vendor / Supplier',
    description: 'Assigned purchase orders',
    permissions: expandRole([
      ['dashboard', ['VIEW'], 'ASSIGNED'],
      ['procurement', ['VIEW'], 'ASSIGNED']
    ])
  }
];

const rolePermCache = new Map(); // roleName -> Map("module:action", dataScope)

export function invalidateRbacCache() {
  rolePermCache.clear();
}

export async function seedRbacIfEmpty() {
  // 1. Upsert all Permission definitions
  const permMap = new Map();
  for (const mod of RBAC_MODULES) {
    for (const act of RBAC_ACTIONS) {
      const p = await prisma.permission.upsert({
        where: { module_action: { module: mod, action: act } },
        update: {},
        create: { module: mod, action: act, description: `${act} access on ${mod}` }
      });
      permMap.set(`${mod}:${act}`, p.id);
    }
  }

  // 2. Ensure baseline system roles exist (only seed permissions if role has 0 RolePermissions yet)
  for (const r of BASELINE_ROLES) {
    const roleRow = await prisma.role.upsert({
      where: { name: r.name },
      update: { displayName: r.displayName, description: r.description, isSystemRole: true },
      create: { name: r.name, displayName: r.displayName, description: r.description, isSystemRole: true }
    });

    const existingCount = await prisma.rolePermission.count({ where: { roleId: roleRow.id } });
    if (existingCount === 0 || (roleRow.isSystemRole && existingCount < r.permissions.length)) {
      await prisma.$transaction(async (tx) => {
        for (const p of r.permissions) {
          const permId = permMap.get(`${p.module}:${p.action}`);
          if (!permId) continue;
          await tx.rolePermission.upsert({
            where: { roleId_permissionId: { roleId: roleRow.id, permissionId: permId } },
            update: {},
            create: { roleId: roleRow.id, permissionId: permId, dataScope: p.dataScope }
          });
        }
      });
    }
  }

  // 3. Link existing users without roleId to their Role record (never overwrite role)
  const unlinkedUsers = await prisma.user.findMany({ where: { roleId: null }, select: { id: true, role: true } });
  if (unlinkedUsers.length) {
    const allRoles = await prisma.role.findMany({ select: { id: true, name: true } });
    const byName = new Map(allRoles.map((r) => [r.name, r.id]));
    for (const u of unlinkedUsers) {
      const rid = byName.get(u.role);
      if (rid) {
        await prisma.user.update({ where: { id: u.id }, data: { roleId: rid } });
      }
    }
  }

  invalidateRbacCache();
}

export async function getUserPermissions(user) {
  if (!user) return new Map();
  const cacheKey = user.roleId || user.role;
  if (rolePermCache.has(cacheKey)) {
    return rolePermCache.get(cacheKey);
  }

  const roleRecord = user.roleId
    ? await prisma.role.findUnique({
        where: { id: user.roleId },
        include: { permissions: { include: { permission: true } } }
      })
    : await prisma.role.findUnique({
        where: { name: user.role },
        include: { permissions: { include: { permission: true } } }
      });

  const permMap = new Map();
  if (roleRecord) {
    for (const rp of roleRecord.permissions) {
      permMap.set(`${rp.permission.module}:${rp.permission.action}`, rp.dataScope);
    }
  } else {
    // Fallback to static baseline if DB not seeded yet
    const def = BASELINE_ROLES.find((b) => b.name === user.role);
    if (def) {
      for (const p of def.permissions) {
        permMap.set(`${p.module}:${p.action}`, p.dataScope);
      }
    }
  }
  rolePermCache.set(cacheKey, permMap);
  return permMap;
}

export async function checkUserPermission(user, moduleName, actionName = 'VIEW') {
  const perms = await getUserPermissions(user);
  const exact = perms.get(`${moduleName}:${actionName}`);
  if (exact) return { allowed: true, scope: exact };
  const manage = perms.get(`${moduleName}:MANAGE`);
  if (manage) return { allowed: true, scope: manage };
  return { allowed: false, scope: null };
}

export function serializePermissionsMap(permMap) {
  const result = {};
  for (const [k, scope] of permMap.entries()) {
    const [mod, act] = k.split(':');
    if (!result[mod]) result[mod] = { actions: [], scope };
    result[mod].actions.push(act);
  }
  return result;
}

export function buildProjectScopeWhere(user, scope = 'ASSIGNED') {
  const companyFilter = scope === 'GLOBAL' ? {} : { companyId: user.companyId || 'default' };
  if (scope === 'GLOBAL' || scope === 'COMPANY') {
    return companyFilter;
  }
  if (user.role === 'CUSTOMER' || user.role === 'CLIENT' || scope === 'OWN') {
    return { ...companyFilter, customerId: user.id };
  }
  if (scope === 'TEAM' && user.teamId) {
    return {
      ...companyFilter,
      OR: [
        { teamId: user.teamId },
        { assignedPmId: user.id },
        { assignedDesignerId: user.id },
        { assignments: { some: { userId: user.id } } }
      ]
    };
  }
  // ASSIGNED or PROJECT scope
  return {
    ...companyFilter,
    OR: [
      { assignedDesignerId: user.id },
      { assignedPmId: user.id },
      { assignedVisualizerId: user.id },
      { assignedSupervisorId: user.id },
      { assignments: { some: { userId: user.id } } }
    ]
  };
}

export function buildLeadScopeWhere(user, scope = 'ASSIGNED') {
  const companyFilter = scope === 'GLOBAL' ? {} : { companyId: user.companyId || 'default' };
  if (scope === 'GLOBAL' || scope === 'COMPANY') {
    return companyFilter;
  }
  if (scope === 'TEAM' && user.teamId) {
    return {
      ...companyFilter,
      OR: [
        { teamId: user.teamId },
        { assignedUserId: user.id },
        { createdById: user.id },
        { assignedTo: user.name }
      ]
    };
  }
  return {
    ...companyFilter,
    OR: [
      { assignedUserId: user.id },
      { createdById: user.id },
      { assignedTo: user.name }
    ]
  };
}
