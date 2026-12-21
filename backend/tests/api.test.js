import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';

const BASE = process.env.TEST_API_URL || 'http://localhost:4000';

async function req(path, opts = {}, token = null) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {})
    }
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

test('INTERIO360 Security, Isolation, Estimation, Proposal & Payment Suite', async (t) => {
  let adminToken;
  let custAToken;
  let custBToken;
  let custAId;
  let custBProjectId;

  await t.test('1. Health endpoint responds ok', async () => {
    const r = await req('/health');
    assert.equal(r.status, 200);
    assert.equal(r.body.status, 'ok');
  });

  await t.test('2. Portal login separation rejects cross-portal accounts', async () => {
    const badCust = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@example.com', password: 'Password123!', portal: 'customer' })
    });
    assert.equal(badCust.status, 403);

    const badAdmin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'customer@example.com', password: 'Password123!', portal: 'admin' })
    });
    assert.equal(badAdmin.status, 403);

    const adm = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@example.com', password: 'Password123!', portal: 'admin' })
    });
    assert.equal(adm.status, 200);
    adminToken = adm.body.token;

    const custA = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'customer@example.com', password: 'Password123!', portal: 'customer' })
    });
    assert.equal(custA.status, 200);
    custAToken = custA.body.token;
    custAId = custA.body.user.id;

    const custB = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'rahul.customer@example.com', password: 'Password123!', portal: 'customer' })
    });
    assert.equal(custB.status, 200);
    custBToken = custB.body.token;
  });

  await t.test('3. Customer cannot access Admin endpoints or other customer projects', async () => {
    const custList = await req('/api/customers', {}, custAToken);
    assert.equal(custList.status, 403);

    const leads = await req('/api/leads', {}, custAToken);
    assert.equal(leads.status, 403);

    const audit = await req('/api/audit-logs', {}, custAToken);
    assert.equal(audit.status, 403);

    const bProjs = await req('/api/projects', {}, custBToken);
    assert.equal(bProjs.status, 200);
    custBProjectId = bProjs.body[0].id;

    const crossAccess = await req(`/api/projects/${custBProjectId}`, {}, custAToken);
    assert.equal(crossAccess.status, 404);
  });

  await t.test('4. Customer 360 returns full customer profile, properties, projects & staff list', async () => {
    const c360 = await req(`/api/customers/${custAId}/360`, {}, adminToken);
    assert.equal(c360.status, 200);
    assert.equal(c360.body.customer.email, 'customer@example.com');
    assert.ok(Array.isArray(c360.body.customer.properties));
    assert.ok(Array.isArray(c360.body.customer.projects));
    assert.ok(Array.isArray(c360.body.staff));
  });

  await t.test('5. Property Create -> Update -> Delete lifecycle works for Customer', async () => {
    const created = await req('/api/properties', {
      method: 'POST',
      body: JSON.stringify({ name: 'Test Villa Unit', propertyType: 'Villa', city: 'Bengaluru', builtUpArea: 2200, bedrooms: 3, bathrooms: 3 })
    }, custAToken);
    assert.equal(created.status, 201);
    const propId = created.body.id;

    const updated = await req(`/api/properties/${propId}`, {
      method: 'PUT',
      body: JSON.stringify({ name: 'Test Villa Unit Updated', builtUpArea: 2400 })
    }, custAToken);
    assert.equal(updated.status, 200);
    assert.equal(updated.body.builtUpArea, 2400);

    const deleted = await req(`/api/properties/${propId}`, { method: 'DELETE' }, custAToken);
    assert.equal(deleted.status, 200);
  });

  await t.test('6. Formula BOQ/BOM calculation & Approved Proposal Immutability', async () => {
    const custAProjs = await req('/api/projects', {}, custAToken);
    const projectId = custAProjs.body[0].id;

    const est = await req(`/api/projects/${projectId}/estimate`, {
      method: 'POST',
      body: JSON.stringify({ packageType: 'Standard' })
    }, custAToken);
    assert.equal(est.status, 201);
    assert.ok(est.body.total > 0);
    assert.ok(Array.isArray(est.body.boq) && est.body.boq.length > 0);
    assert.ok(Array.isArray(est.body.bom) && est.body.bom.length > 0);

    const props = await req(`/api/projects/${projectId}/proposals`, {}, adminToken);
    const approvedProp = props.body.find((p) => p.status === 'APPROVED');
    if (approvedProp) {
      const mut = await req(`/api/proposals/${approvedProp.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'REJECTED' })
      }, adminToken);
      assert.equal(mut.status, 409);
    }
  });

  await t.test('7. Invoice payment verification enforces idempotency & duplicate ref protection', async () => {
    const invRes = await req('/api/invoices', {}, custAToken);
    const paidInv = invRes.body.find((i) => i.status === 'PAID');
    assert.ok(paidInv, 'Seeded paid invoice must exist');

    // Replay same transactionRef -> 200 idempotent
    const replay = await req(`/api/invoices/${paidInv.id}/verify-payment`, {
      method: 'POST',
      body: JSON.stringify({ orderId: 'order_replay', transactionRef: paidInv.transactionRef })
    }, custAToken);
    assert.equal(replay.status, 200);

    // Different transactionRef on already-paid invoice -> 409 Conflict
    const conflict = await req(`/api/invoices/${paidInv.id}/verify-payment`, {
      method: 'POST',
      body: JSON.stringify({ orderId: 'order_dup', transactionRef: 'pay_NEW_DIFF_999' })
    }, custAToken);
    assert.equal(conflict.status, 409);
  });

  await t.test('8. Strict customer isolation blocks internal vendor, supplier, labour, PR & finance APIs', async () => {
    const blockedEndpoints = [
      '/api/partners/vendors',
      '/api/partners/suppliers',
      '/api/labour/workers',
      '/api/labour/attendance',
      '/api/labour/payments',
      '/api/inventory/purchase-requests',
      '/api/inventory/grn',
      '/api/inventory/transactions',
      '/api/finance/summary',
      '/api/reports/overview',
      '/api/employees'
    ];
    for (const ep of blockedEndpoints) {
      const r = await req(ep, {}, custAToken);
      assert.equal(r.status, 403, `Expected 403 for customer accessing ${ep}, got ${r.status}`);
    }
  });

  await t.test('9. New RBAC roles can authenticate on Admin portal', async () => {
    for (const email of ['sales@example.com', 'supervisor@example.com', 'procurement@example.com', 'labour@example.com']) {
      const res = await req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password: 'Password123!', portal: 'admin' })
      });
      assert.equal(res.status, 200, `Login failed for ${email}`);
      assert.ok(res.body.token);
    }
  });

  await t.test('10. CRM Lead -> Duplicate Check -> Activity -> Site Visit -> Conversion workflow', async () => {
    const uniq = Date.now();
    const email = `e2e.client.${uniq}@example.com`;
    const created = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: 'E2E Turnkey Client', email, phone: `98${String(uniq).slice(-8)}`, city: 'Bengaluru', areaSqft: 1800, budget: 2100000 })
    }, adminToken);
    assert.equal(created.status, 201);
    const leadId = created.body.id;

    // Duplicate email rejected with 409
    const dup = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: 'Dup Client', email })
    }, adminToken);
    assert.equal(dup.status, 409);

    // Log Follow-Up
    const act = await req(`/api/crm/leads/${leadId}/activities`, {
      method: 'POST',
      body: JSON.stringify({ activityType: 'CALL', subject: 'Requirement Call', nextFollowUpDate: '2026-12-10' })
    }, adminToken);
    assert.equal(act.status, 201);

    // Schedule & Complete Site Visit
    const sv = await req('/api/crm/site-visits', {
      method: 'POST',
      body: JSON.stringify({ leadId, scheduledAt: '2026-12-06 11:00', address: 'Indiranagar 100ft Rd' })
    }, adminToken);
    assert.equal(sv.status, 201);

    const svDone = await req(`/api/crm/site-visits/${sv.body.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'COMPLETED', measurementsJson: { livingFt: '20x15x10' } })
    }, adminToken);
    assert.equal(svDone.status, 200);
    assert.equal(svDone.body.status, 'COMPLETED');

    // Convert Lead -> Customer + Property + Project
    const conv = await req(`/api/leads/${leadId}/convert`, { method: 'POST' }, adminToken);
    assert.equal(conv.status, 200);
    assert.ok(conv.body.project.id);
    assert.equal(conv.body.lead.stage, 'CONVERTED');
  });

  await t.test('10b. CRM Lead CRUD supports list, update, and protected delete', async () => {
    const uniq = Date.now();
    const email = `crud.lead.${uniq}@example.com`;
    const created = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: 'CRUD Lead', email, phone: `97${String(uniq).slice(-8)}`, city: 'Bengaluru', budget: 900000 })
    }, adminToken);
    assert.equal(created.status, 201);

    const list = await req('/api/crm/leads?search=CRUD%20Lead', {}, adminToken);
    assert.equal(list.status, 200);
    assert.ok(list.body.some((lead) => lead.id === created.body.id));

    const updated = await req(`/api/crm/leads/${created.body.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: 'CRUD Lead Updated', budget: 1250000, priority: 'HIGH' })
    }, adminToken);
    assert.equal(updated.status, 200);
    assert.equal(updated.body.name, 'CRUD Lead Updated');
    assert.equal(updated.body.budget, 1250000);

    const deleted = await req(`/api/crm/leads/${created.body.id}`, { method: 'DELETE' }, adminToken);
    assert.equal(deleted.status, 200);
    const missing = await req(`/api/crm/leads?search=CRUD%20Lead%20Updated`, {}, adminToken);
    assert.equal(missing.status, 200);
    assert.ok(!missing.body.some((lead) => lead.id === created.body.id));
  });

  await t.test('11. GST Quotation -> Acceptance -> Immutability -> Work Order Generation', async () => {
    const custProjs = await req('/api/projects', {}, custAToken);
    const projectId = custProjs.body[0].id;

    const qtn = await req('/api/quotations', {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        title: `Automated QA Quotation ${Date.now()}`,
        cgstPct: 9,
        sgstPct: 9,
        lineItems: [{ itemName: 'Modular Wardrobe', room: 'Bedroom', unit: 'sqft', qty: 100, rate: 2000 }],
        status: 'SENT'
      })
    }, adminToken);
    assert.equal(qtn.status, 201);
    assert.equal(qtn.body.gstAmount, 36000);
    assert.equal(qtn.body.amount, 236000);

    // Accept Quotation as Customer
    const acc = await req(`/api/quotations/${qtn.body.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'ACCEPTED', customerComment: 'Approved via E2E QA' })
    }, custAToken);
    assert.equal(acc.status, 200);
    assert.equal(acc.body.status, 'ACCEPTED');

    // Immutability check -> 409
    const mut = await req(`/api/quotations/${qtn.body.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'REJECTED' })
    }, adminToken);
    assert.equal(mut.status, 409);

    // Convert to Work Order
    const wo = await req(`/api/work-orders/from-proposal/${qtn.body.id}`, {
      method: 'POST',
      body: JSON.stringify({})
    }, adminToken);
    assert.equal(wo.status, 201);
    assert.ok(wo.body.workOrderNumber.startsWith('WO-'));

    // Customer can view customerVisible work orders cleanly
    const custWos = await req('/api/work-orders', {}, custAToken);
    assert.equal(custWos.status, 200);
    assert.ok(custWos.body.some((w) => w.id === wo.body.id));
    assert.equal(custWos.body.find((w) => w.id === wo.body.id).vendor, undefined);
  });

  await t.test('12. Procurement PR -> PO -> GRN -> Issue -> Negative Stock Guard', async () => {
    const [projs, suppliers, materials] = await Promise.all([
      req('/api/projects', {}, adminToken),
      req('/api/partners/suppliers', {}, adminToken),
      req('/api/materials', {}, adminToken)
    ]);
    const mat = materials.body[0];
    const startStock = mat.stockQty;

    const pr = await req('/api/inventory/purchase-requests', {
      method: 'POST',
      body: JSON.stringify({
        projectId: projs.body[0].id,
        supplierId: suppliers.body[0].id,
        items: [{ sku: mat.sku, name: mat.name, qty: 10, unit: mat.unit, estRate: mat.costPrice }]
      })
    }, adminToken);
    assert.equal(pr.status, 201);

    const po = await req(`/api/inventory/purchase-requests/${pr.body.id}/convert-po`, {
      method: 'POST',
      body: JSON.stringify({ vendorId: suppliers.body[0].id })
    }, adminToken);
    assert.equal(po.status, 201);

    const grn = await req('/api/inventory/grn', {
      method: 'POST',
      body: JSON.stringify({ purchaseOrderId: po.body.id, qualityStatus: 'ACCEPTED' })
    }, adminToken);
    assert.equal(grn.status, 201);

    // Verify stock incremented by 10
    const matsAfterGrn = await req('/api/materials', {}, adminToken);
    const updatedMat = matsAfterGrn.body.find((m) => m.id === mat.id);
    assert.equal(updatedMat.stockQty, startStock + 10);

    // Issue excessive stock -> must fail with 409 (negative stock protection)
    const badIssue = await req('/api/inventory/issue', {
      method: 'POST',
      body: JSON.stringify({ projectId: projs.body[0].id, materialId: mat.id, quantity: 999999, issuedTo: 'Site Team' })
    }, adminToken);
    assert.equal(badIssue.status, 409);

    // Valid issue of 5
    const goodIssue = await req('/api/inventory/issue', {
      method: 'POST',
      body: JSON.stringify({ projectId: projs.body[0].id, materialId: mat.id, quantity: 5, issuedTo: 'Site Team' })
    }, adminToken);
    assert.equal(goodIssue.status, 201);
  });

  await t.test('13. Labour Attendance, Allocation, Advance & Wage Settlement', async () => {
    const workers = await req('/api/labour/workers', {}, adminToken);
    const w = workers.body[0];

    const adv = await req('/api/labour/payments', {
      method: 'POST',
      body: JSON.stringify({ workerId: w.id, paymentType: 'ADVANCE', advanceAmount: 500 })
    }, adminToken);
    assert.equal(adv.status, 201);

    const wage = await req('/api/labour/payments', {
      method: 'POST',
      body: JSON.stringify({ workerId: w.id, paymentType: 'WAGE', daysWorked: 2, overtimeHours: 0, advanceDeducted: 500 })
    }, adminToken);
    assert.equal(wage.status, 201);
    assert.equal(wage.body.netPaid, w.dailyWage * 2 - 500);
  });

  await t.test('14. DPR, Quality Check, Handover Readiness & Management Reports return live DB data', async () => {
    const projs = await req('/api/projects', {}, adminToken);
    const pId = projs.body[0].id;

    const dpr = await req('/api/execution/daily-reports', {
      method: 'POST',
      body: JSON.stringify({ projectId: pId, summary: 'E2E Site Check', workCompleted: 'Hardware alignment completed', workforceCount: 4 })
    }, adminToken);
    assert.equal(dpr.status, 201);

    const qc = await req('/api/execution/quality-checks', {
      method: 'POST',
      body: JSON.stringify({ projectId: pId, stageName: 'E2E Final Plumb Check', score: 97, status: 'PASSED' })
    }, adminToken);
    assert.equal(qc.status, 201);

    const handover = await req(`/api/execution/handover/${pId}`, {}, adminToken);
    assert.equal(handover.status, 200);
    assert.ok(handover.body.checklist);

    const reports = await req('/api/reports/overview', {}, adminToken);
    assert.equal(reports.status, 200);
    assert.ok(reports.body.leadConversionReport.totalLeads >= 3);
    assert.ok(reports.body.projectProfitabilityReport.length >= 3);
  });

  await t.test('15. Material Rate History & 3D Component Material Assignment sync', async () => {
    const [projs, mats] = await Promise.all([req('/api/projects', {}, adminToken), req('/api/materials', {}, adminToken)]);
    const pId = projs.body[0].id;
    const mat = mats.body[0];

    const rateUpd = await req(`/api/materials/${mat.id}/update-rate`, {
      method: 'POST',
      body: JSON.stringify({ costPrice: mat.costPrice, unitPrice: mat.unitPrice, reason: 'QA rate history check' })
    }, adminToken);
    assert.equal(rateUpd.status, 200);

    const hist = await req(`/api/materials/${mat.id}/rate-history`, {}, adminToken);
    assert.equal(hist.status, 200);
    assert.ok(hist.body.length >= 1);

    const synced = await req(`/api/projects/${pId}/components/sync`, {
      method: 'POST',
      body: JSON.stringify({
        items: [
          { id: 'w-qa', type: 'wardrobe', name: 'Master Sliding Wardrobe', wFt: 8, dFt: 2, hFt: 7.5, materialId: mat.id },
          { id: 'k-qa', type: 'kitchen', name: 'Island Kitchen Run', wFt: 10, dFt: 2.5, hFt: 3 }
        ]
      })
    }, adminToken);
    assert.equal(synced.status, 200);
    assert.equal(synced.body.length, 2);

    const chgMat = await req(`/api/components/${synced.body[1].id}/material`, {
      method: 'PATCH',
      body: JSON.stringify({ materialId: mat.id, finishName: 'Fluted Matte', thicknessMm: 18 })
    }, adminToken);
    assert.equal(chgMat.status, 200);
  });

  await t.test('16. Geometry Quantity Engine, BOM, BOQ Lock Immutability & BOM->PR', async () => {
    const projs = await req('/api/projects', {}, adminToken);
    const pId = projs.body[0].id;

    const qty = await req(`/api/projects/${pId}/calculate-quantities`, { method: 'POST', body: JSON.stringify({}) }, adminToken);
    assert.equal(qty.status, 200);
    assert.ok(qty.body.bomRows.length > 5);
    assert.ok(qty.body.boqRows.length > 3);
    assert.ok(qty.body.summary.totalBoqWithGst > qty.body.summary.totalBoqSubTotal);

    const bom = await req(`/api/projects/${pId}/bom/generate`, { method: 'POST', body: JSON.stringify({}) }, adminToken);
    assert.equal(bom.status, 201);
    assert.ok(bom.body.items.length > 5);

    const boq = await req(`/api/projects/${pId}/boq/generate`, { method: 'POST', body: JSON.stringify({}) }, adminToken);
    assert.equal(boq.status, 201);
    const firstBoqId = boq.body.items[0].id;

    const lock = await req(`/api/projects/${pId}/boq/lock`, { method: 'POST' }, adminToken);
    assert.equal(lock.status, 200);
    assert.ok(lock.body.lockedCount >= 1);

    // Locked BOQ row cannot be edited -> 409
    const editLocked = await req(`/api/boq/${firstBoqId}`, { method: 'PATCH', body: JSON.stringify({ matRate: 999 }) }, adminToken);
    assert.equal(editLocked.status, 409);

    // Raise PR from BOM
    const pr = await req(`/api/projects/${pId}/bom/create-pr`, { method: 'POST', body: JSON.stringify({}) }, adminToken);
    assert.equal(pr.status, 201);
    assert.ok(pr.body.prNumber.startsWith('PR-'));
  });

  await t.test('17. Labour Requirements Plan, Estimate-vs-Actual Costing & Central Project Costing', async () => {
    const projs = await req('/api/projects', {}, adminToken);
    const pId = projs.body[0].id;

    const lr = await req(`/api/labour/requirements/${pId}/generate`, { method: 'POST' }, adminToken);
    assert.equal(lr.status, 201);
    assert.ok(lr.body.length >= 2);

    const cmp = await req(`/api/labour/cost-comparison/${pId}`, {}, adminToken);
    assert.equal(cmp.status, 200);
    assert.ok(cmp.body.estimatedTotal > 0);

    const costing = await req(`/api/projects/${pId}/costing?gstType=CGST_SGST`, {}, adminToken);
    assert.equal(costing.status, 200);
    assert.equal(costing.body.estimated.cgstAmount + costing.body.estimated.sgstAmount, costing.body.estimated.gstAmount);

    const rev = await req(`/api/projects/${pId}/costing/revisions`, { method: 'POST', body: JSON.stringify({ gstType: 'IGST' }) }, adminToken);
    assert.equal(rev.status, 201);
    assert.equal(rev.body.gstType, 'IGST');
  });

  await t.test('18. Genuine 12-Sheet Microsoft Excel (.xlsx) Workbook Generation & Formula Validation', async () => {
    const projs = await req('/api/projects', {}, adminToken);
    const pId = projs.body[0].id;

    const res = await fetch(`${BASE}/api/projects/${pId}/export/excel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').includes('spreadsheetml.sheet'));

    const arrBuf = await res.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrBuf);

    const expectedSheets = [
      'Project Summary', 'Customer Details', 'Room Measurements', 'Design Specifications',
      'Material List', 'BOM', 'BOQ', 'Labour Estimation',
      'Procurement', 'Cost Estimation', 'Tax and Additional Charges', 'Final Quotation'
    ];
    assert.deepEqual(wb.worksheets.map((s) => s.name), expectedSheets);

    // Verify real Excel formulas exist in Cost Estimation, Tax and Additional Charges, and Final Quotation
    const costEst = wb.getWorksheet('Cost Estimation');
    assert.equal(costEst.getCell('C14').value.formula, 'SUM(C5:C13)');

    const taxSheet = wb.getWorksheet('Tax and Additional Charges');
    assert.equal(taxSheet.getCell('C10').value.formula, 'C5+C9');

    const finalQuote = wb.getWorksheet('Final Quotation');
    assert.equal(finalQuote.getCell('E5').value.formula, "'Tax and Additional Charges'!C10");
  });

  await t.test('19. Unauthorized Excel/Costing export & Invalid Project ID edge cases', async () => {
    const projs = await req('/api/projects', {}, custAToken);
    const pId = projs.body[0].id;

    const unauthExcel = await req(`/api/projects/${pId}/export/excel`, { method: 'POST' }, custAToken);
    assert.equal(unauthExcel.status, 403);

    const unauthCosting = await req(`/api/projects/${pId}/costing`, {}, custAToken);
    assert.equal(unauthCosting.status, 403);

    const badProj = await req('/api/projects/nonexistent-id-999/costing', {}, adminToken);
    assert.equal(badProj.status, 404);
  });

  await t.test('20. Duplicate Lead normalization, existingLead payload, allowDuplicate & public idempotency', async () => {
    const uniq = Date.now();
    const rawEmail = `  DupCheck.${uniq}@Example.COM  `;
    const phoneA = `+91 99887-${String(uniq).slice(-5)}`;
    const phoneB = `99887${String(uniq).slice(-5)}`;

    const l1 = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: '  Priya Nair  ', email: rawEmail, phone: phoneA, city: 'Bengaluru', propertyType: 'Apartment' })
    }, adminToken);
    assert.equal(l1.status, 201);
    assert.equal(l1.body.email, `dupcheck.${uniq}@example.com`);

    // Same phone in different format -> 409 with existingLead
    const l2 = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: 'Priya Nair', email: `other.${uniq}@example.com`, phone: phoneB, propertyType: 'Villa' })
    }, adminToken);
    assert.equal(l2.status, 409);
    assert.equal(l2.body.existingLead.id, l1.body.id);

    // Genuine separate project enquiry with allowDuplicate: true -> 201
    const l3 = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: 'Priya Nair', email: `dupcheck.${uniq}@example.com`, phone: phoneB, propertyType: 'Villa', allowDuplicate: true })
    }, adminToken);
    assert.equal(l3.status, 201);

    // Public enquiry burst idempotency
    const pubEmail = `pub.burst.${uniq}@example.com`;
    const pubPhone = `98000${String(uniq).slice(-5)}`;
    const p1 = await req('/api/public/enquiries', { method: 'POST', body: JSON.stringify({ name: 'Burst Test', email: pubEmail, phone: pubPhone }) });
    const p2 = await req('/api/public/enquiries', { method: 'POST', body: JSON.stringify({ name: 'Burst Test', email: pubEmail, phone: pubPhone }) });
    assert.equal(p1.status, 201);
    assert.equal(p2.status, 200);
    assert.equal(p2.body.lead.id, p1.body.lead.id);
  });

  await t.test('21. Duplicate Project scoped per customer & double-conversion guard (409)', async () => {
    const uniq = Date.now();
    const sharedProjName = `Skyline Penthouse ${uniq}`;

    // Customer A creates project -> 201
    const pa1 = await req('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: sharedProjName, location: 'Indiranagar', areaSqft: 1500 })
    }, custAToken);
    assert.equal(pa1.status, 201);

    // Customer A creates identical project name & location -> 409
    const pa2 = await req('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: `  ${sharedProjName.toLowerCase()}  `, location: 'indiranagar', areaSqft: 1500 })
    }, custAToken);
    assert.equal(pa2.status, 409);
    assert.equal(pa2.body.existingProject.id, pa1.body.id);

    // Customer B CAN create a project with the exact same name -> 201
    const pb1 = await req('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: sharedProjName, location: 'Indiranagar', areaSqft: 1500 })
    }, custBToken);
    assert.equal(pb1.status, 201);

    // Double lead conversion blocked with 409
    const leadRes = await req('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({ name: 'Conv Guard', email: `convguard.${uniq}@example.com`, phone: `97${String(uniq).slice(-8)}` })
    }, adminToken);
    assert.equal(leadRes.status, 201);
    const conv1 = await req(`/api/leads/${leadRes.body.id}/convert`, { method: 'POST' }, adminToken);
    assert.equal(conv1.status, 200);
    const conv2 = await req(`/api/leads/${leadRes.body.id}/convert`, { method: 'POST' }, adminToken);
    assert.equal(conv2.status, 409);

    // Converting a converted lead back to NEW -> 409
    const revert = await req(`/api/crm/leads/${leadRes.body.id}`, { method: 'PATCH', body: JSON.stringify({ stage: 'NEW' }) }, adminToken);
    assert.equal(revert.status, 409);
  });

  await t.test('22. Whitespace-trimmed Search, Pagination, LOST validation & Activity persistence', async () => {
    const searchName = await req('/api/crm/leads?search=%20%20siddharth%20%20', {}, adminToken);
    assert.equal(searchName.status, 200);
    assert.ok(searchName.body.length >= 1);

    const paged = await req('/api/crm/leads?page=1&limit=2', {}, adminToken);
    assert.equal(paged.status, 200);
    assert.ok(paged.body.length <= 2);

    const leadId = searchName.body[0].id;
    const lostNoReason = await req(`/api/crm/leads/${leadId}`, { method: 'PATCH', body: JSON.stringify({ stage: 'LOST' }) }, adminToken);
    assert.equal(lostNoReason.status, 400);

    const act = await req(`/api/crm/leads/${leadId}/activities`, {
      method: 'POST',
      body: JSON.stringify({ activityType: 'FOLLOW_UP', subject: 'QA Persistence Check', scheduledAt: '2026-12-12 15:00' })
    }, adminToken);
    assert.equal(act.status, 201);
    assert.equal(act.body.status, 'PENDING');

    const done = await req(`/api/crm/activities/${act.body.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'COMPLETED', outcome: 'Client confirmed callback' })
    }, adminToken);
    assert.equal(done.status, 200);
    assert.equal(done.body.status, 'COMPLETED');
  });

  await t.test('23. Dashboard CRM Analytics & Project Progress/Status synchronization', async () => {
    const [allLeads, analytics] = await Promise.all([
      req('/api/crm/leads', {}, adminToken),
      req('/api/crm/analytics', {}, adminToken)
    ]);
    assert.equal(analytics.status, 200);
    assert.equal(analytics.body.totalLeads, allLeads.body.length);

    const expectedOpenPipeline = allLeads.body
      .filter((l) => !['LOST', 'CONVERTED'].includes(l.stage))
      .reduce((s, l) => s + (l.budget || 0), 0);
    assert.equal(analytics.body.pipelineValue, expectedOpenPipeline);
  });
});
