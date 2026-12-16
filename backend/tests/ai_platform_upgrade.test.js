import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';

const BASE = process.env.TEST_API_URL || 'http://localhost:4000';

async function req(path, options = {}, token = null) {
  const headers = { ...(options.headers || {}) };
  if (!headers['Content-Type'] && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const body = await res.json().catch(() => ({}));
    return { status: res.status, headers: res.headers, body };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buffer: buf };
}

async function login(email, portal = 'admin') {
  const res = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Password123!', portal })
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body;
}

async function buildSampleWorkbookBase64(sheetsSpec) {
  const wb = new ExcelJS.Workbook();
  for (const s of sheetsSpec) {
    const ws = wb.addWorksheet(s.name);
    for (const row of s.rows) ws.addRow(row);
  }
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return buf.toString('base64');
}

test('DEZINE STREET AI Interior Design & ERP Platform — Full End-to-End QA Suite', async (t) => {
  const admin = await login('admin@example.com', 'admin');
  const custA = await login('customer@example.com', 'customer');
  const custB = await login('rahul.customer@example.com', 'customer');

  const adminDash = await req('/api/dashboard', {}, admin.token);
  assert.equal(adminDash.status, 200);
  const project = adminDash.body.projects?.[0];
  assert.ok(project?.id, 'At least one seeded project must exist');

  await t.test('QA-01 (Module 1): Dashboard returns all 10 executive KPIs', async () => {
    const m = adminDash.body.metrics;
    for (const key of [
      'customers', 'leads', 'activeProjects', 'pendingDesignApprovals',
      'totalEstimatedValue', 'generatedBomReports', 'generatedBoqReports',
      'procurementPendingCount', 'labourExpenses', 'completedProjects'
    ]) {
      assert.equal(typeof m[key], 'number', `Missing numeric KPI: ${key}`);
    }
  });

  await t.test('QA-02 (Module 2): Excel Lead Import classifies, validates, detects duplicates, and persists', async () => {
    const uniqueSuffix = Date.now();
    const uniquePhone = `9${String(uniqueSuffix).slice(-9)}`;
    const b64 = await buildSampleWorkbookBase64([
      {
        name: 'CRM Leads',
        rows: [
          ['Customer Name', 'Phone', 'Email', 'Address', 'Budget'],
          [`QA Lead ${uniqueSuffix}`, uniquePhone, `qalead${uniqueSuffix}@example.com`, 'Indiranagar, Bengaluru', 1250000],
          [`QA Lead Dup ${uniqueSuffix}`, uniquePhone, `qalead${uniqueSuffix}@example.com`, 'Indiranagar, Bengaluru', 1250000],
          ['Bad Row', '123', 'invalid-email', 'Nowhere', 500000]
        ]
      }
    ]);

    const upload = await req('/api/import/excel', {
      method: 'POST',
      body: JSON.stringify({ fileName: 'crm_leads_test.xlsx', base64Data: b64 })
    }, admin.token);
    assert.equal(upload.status, 201);
    assert.equal(upload.body.classification.documentType, 'CRM_LEADS');
    assert.equal(upload.body.workbook.errorRows, 1);
    assert.ok(upload.body.workbook.duplicateRows >= 1);

    const preview = await req(`/api/import/${upload.body.id}/preview`, {}, admin.token);
    assert.equal(preview.status, 200);

    const confirm = await req(`/api/import/${upload.body.id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ skipDuplicates: true })
    }, admin.token);
    assert.equal(confirm.status, 200);
    assert.equal(confirm.body.result.imported, 1);
    assert.equal(confirm.body.workbook.status, 'CONFIRMED');
  });

  await t.test('QA-03 (Module 2): Excel Document Classification distinguishes Material Price List & Labour Sheet', async () => {
    const matB64 = await buildSampleWorkbookBase64([
      {
        name: 'Material Price List',
        rows: [
          ['SKU', 'Category', 'Material Name', 'Brand', 'Unit', 'Cost Rate', 'Selling Rate'],
          ['QA-MAT-01', 'Plywood', 'QA BWP 710 Plywood', 'CenturyPly', 'sheet', 2100, 2600]
        ]
      }
    ]);
    const matRes = await req('/api/import/excel', {
      method: 'POST',
      body: JSON.stringify({ fileName: 'materials_2026.xlsx', base64Data: matB64 })
    }, admin.token);
    assert.equal(matRes.status, 201);
    assert.equal(matRes.body.classification.documentType, 'MATERIAL_PRICE_LIST');

    const labB64 = await buildSampleWorkbookBase64([
      {
        name: 'Labour Wages',
        rows: [
          ['Trade', 'Skill Level', 'Daily Wage'],
          ['Carpenter', 'SKILLED', 1200]
        ]
      }
    ]);
    const labRes = await req('/api/import/excel', {
      method: 'POST',
      body: JSON.stringify({ fileName: 'labour_rates.xlsx', base64Data: labB64 })
    }, admin.token);
    assert.equal(labRes.status, 201);
    assert.equal(labRes.body.classification.documentType, 'LABOUR_SHEET');
  });

  await t.test('QA-04 (Module 3): Floor Plan DXF upload, analysis, manual dimension correction, and designer approval', async () => {
    const sampleDxf = [
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'TEXT', '1', 'Master Bedroom 12\'0" x 14\'0"',
      '0', 'TEXT', '1', 'Kitchen 10\'0" x 8\'6"',
      '0', 'TEXT', '1', 'Utility (unclear)',
      '0', 'ENDSEC', '0', 'EOF'
    ].join('\n');

    const up = await req('/api/floorplans/upload', {
      method: 'POST',
      body: JSON.stringify({
        fileName: 'apt_C222.dxf',
        base64Data: Buffer.from(sampleDxf, 'utf8').toString('base64'),
        projectId: project.id,
        unitSystem: 'mm',
        autoAnalyze: true
      })
    }, admin.token);
    assert.equal(up.status, 201);
    assert.ok(up.body.rooms.length >= 2, 'Must detect rooms from DXF');

    // Attempt approval with missing Utility dimensions — MUST fail (data accuracy rule)
    const badApprove = await req(`/api/floorplans/${up.body.id}/approve`, { method: 'POST', body: '{}' }, admin.token);
    assert.equal(badApprove.status, 400);

    // Manually enter verified dimensions for all rooms in mm
    const updated = await req(`/api/floorplans/${up.body.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        builtUpAreaSqft: 1350,
        rooms: [
          { name: 'Master Bedroom', roomType: 'Master Bedroom', lengthMm: 3658, widthMm: 4267, sourceType: 'MANUAL', isVerified: true },
          { name: 'Kitchen', roomType: 'Kitchen', lengthMm: 3048, widthMm: 2591, sourceType: 'MANUAL', isVerified: true },
          { name: 'Utility', roomType: 'Utility', lengthMm: 1829, widthMm: 1524, sourceType: 'MANUAL', isVerified: true }
        ]
      })
    }, admin.token);
    assert.equal(updated.status, 200);
    assert.equal(updated.body.unidentifiedCount, 0);

    const approved = await req(`/api/floorplans/${up.body.id}/approve`, { method: 'POST', body: '{}' }, admin.token);
    assert.equal(approved.status, 200);
    assert.equal(approved.body.status, 'APPROVED');
  });

  await t.test('QA-05 (Module 5, 6, 7): AI Interior Design Generator produces 3 geometry variations & supports approval', async () => {
    const gen = await req('/api/design/generate', {
      method: 'POST',
      body: JSON.stringify({
        projectId: project.id,
        designStyle: 'Japandi',
        packageTier: 'Standard',
        variationsCount: 3
      })
    }, admin.token);
    assert.equal(gen.status, 201);
    assert.equal(gen.body.variations.length, 3);
    const first = gen.body.variations[0];
    assert.ok(first.canvasData.items.length >= 3, 'Generated variation must have real 2D/3D items');
    assert.ok(first.estimatedCost > 0, 'Generated variation must have calculated cost');

    const sync3d = await req(`/api/design/${first.id}/3d`, { method: 'POST', body: JSON.stringify({}) }, admin.token);
    assert.equal(sync3d.status, 200);
    assert.ok(sync3d.body.roomDimensionsMm.lengthMm > 0);

    const appv = await req(`/api/design/${first.id}/approve`, { method: 'POST', body: JSON.stringify({ status: 'APPROVED' }) }, admin.token);
    assert.equal(appv.status, 200);
    assert.equal(appv.body.status, 'APPROVED');
  });

  await t.test('QA-06 (Module 8, 9, 10): BOM, BOQ & Costing APIs compute traceable formulas & 3-tier package comparison', async () => {
    const bom = await req('/api/bom/generate', {
      method: 'POST',
      body: JSON.stringify({ projectId: project.id, packageType: 'Standard' })
    }, admin.token);
    assert.equal(bom.status, 201);
    assert.ok(bom.body.items.length > 0);
    assert.ok(bom.body.items[0].formula, 'BOM item must include traceable formula');

    const boq = await req('/api/boq/generate', {
      method: 'POST',
      body: JSON.stringify({ projectId: project.id, packageType: 'Standard' })
    }, admin.token);
    assert.equal(boq.status, 201);
    assert.ok(boq.body.items.length > 0);
    assert.ok(boq.body.items[0].formula, 'BOQ item must include traceable formula');

    const cost = await req(`/api/costing/${project.id}`, {}, admin.token);
    assert.equal(cost.status, 200);
    assert.equal(cost.body.packages.length, 3);
    const [basic, std, prem] = cost.body.packages;
    assert.ok(basic.finalValue < std.finalValue && std.finalValue < prem.finalValue, 'BASIC < STANDARD < PREMIUM');
  });

  await t.test('QA-07 (Module 12): 12-Sheet Excel Workbook (with formulas) & PDF Reports export cleanly', async () => {
    const xlRes = await req('/api/reports/excel', {
      method: 'POST',
      body: JSON.stringify({ projectId: project.id })
    }, admin.token);
    assert.equal(xlRes.status, 200);
    assert.ok(xlRes.buffer.length > 5000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlRes.buffer);
    assert.equal(wb.worksheets.length, 12, 'Excel workbook must contain exactly 12 sheets');
    assert.equal(wb.worksheets[0].name, 'Project Summary');
    assert.equal(wb.worksheets[11].name, 'Final Quotation');

    const pdfRes = await req('/api/reports/pdf', {
      method: 'POST',
      body: JSON.stringify({ projectId: project.id, reportType: 'quotation' })
    }, admin.token);
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.buffer.subarray(0, 4).toString('ascii'), '%PDF', 'PDF must have valid %PDF header');
  });

  await t.test('QA-08 (Module 16 & 17 Security): Cross-customer isolation prevents Customer B from accessing Customer A costing/reports', async () => {
    const custAProjects = (await req('/api/projects', {}, custA.token)).body;
    const projA = custAProjects[0];
    const forbidden = await req(`/api/costing/${projA.id}`, {}, custB.token);
    assert.equal(forbidden.status, 403);
  });
});
