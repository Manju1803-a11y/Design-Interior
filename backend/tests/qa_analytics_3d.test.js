import test from 'node:test';
import assert from 'node:assert/strict';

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
  return { status: res.status, headers: res.headers, body };
}

test('DEZINE STREET QA Regression Suite: Command Center, Analytics, 3D Save/Sync & APIs', async (t) => {
  let adminToken;
  let designerToken;
  let customerToken;
  let projectId;
  let createdRoomId;

  await t.test('Setup: Login admin, designer, and customer accounts', async () => {
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@example.com', password: 'Password123!', portal: 'admin' })
    });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.body.token;

    const custLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'customer@example.com', password: 'Password123!', portal: 'customer' })
    });
    assert.equal(custLogin.status, 200);
    customerToken = custLogin.body.token;

    const desLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'designer@example.com', password: 'Password123!', portal: 'admin' })
    });
    if (desLogin.status === 200) {
      designerToken = desLogin.body.token;
    }
  });

  await t.test('QA-01: Command Center & Analytics KPIs match database records and include all 7 chart datasets', async () => {
    const dash = await req('/api/dashboard?range=all', {}, adminToken);
    assert.equal(dash.status, 200);
    assert.equal(dash.headers.get('cache-control'), 'no-store');

    const { metrics, charts, projects } = dash.body;
    assert.ok(projects.length > 0, 'Expected at least 1 seeded project');
    projectId = projects[0].id;

    // Verify KPI presence and arithmetic consistency
    assert.equal(metrics.projects, projects.length);
    assert.equal(metrics.activeProjects + metrics.completedProjects, metrics.projects);
    assert.equal(typeof metrics.leads, 'number');
    assert.equal(typeof metrics.customers, 'number');
    assert.equal(typeof metrics.amountPaid, 'number');
    assert.equal(typeof metrics.outstandingAmount, 'number');
    assert.equal(typeof metrics.quotations, 'number');
    assert.equal(typeof metrics.workOrders, 'number');
    assert.equal(metrics.amountPaid + metrics.outstandingAmount, metrics.totalInvoiced);

    // Cross-check revenue against /api/finance/summary
    const fin = await req('/api/finance/summary', {}, adminToken);
    assert.equal(fin.status, 200);
    assert.equal(metrics.amountPaid, fin.body.totals.customerReceived);
    assert.equal(metrics.outstandingAmount, fin.body.totals.customerReceivable);

    // Verify all 7 required analytics charts exist as arrays
    for (const key of [
      'leadFunnelChart',
      'revenueTrendsChart',
      'projectProgressChart',
      'customerAcquisitionChart',
      'materialConsumptionChart',
      'budgetVsActualChart',
      'workOrderStatusChart'
    ]) {
      assert.ok(Array.isArray(charts[key]), `Expected charts.${key} to be an array`);
    }
    assert.equal(charts.leadFunnelChart.length, 5);
    assert.equal(charts.projectProgressChart.length, projects.length);
    assert.equal(charts.budgetVsActualChart.length, projects.length);
  });

  await t.test('QA-02: Analytics date range filters enforce boundaries cleanly without stale data or duplicates', async () => {
    const recent = await req('/api/dashboard?range=30d', {}, adminToken);
    assert.equal(recent.status, 200);
    assert.equal(recent.body.filter.range, '30d');

    const emptyWindow = await req('/api/dashboard?from=2099-01-01&to=2099-01-31', {}, adminToken);
    assert.equal(emptyWindow.status, 200);
    assert.equal(emptyWindow.body.metrics.projects, 0);
    assert.equal(emptyWindow.body.metrics.leads, 0);
    assert.equal(emptyWindow.body.metrics.amountPaid, 0);
    assert.equal(emptyWindow.body.metrics.workOrders, 0);
    assert.equal(emptyWindow.body.charts.projectProgressChart.length, 0);
    assert.equal(emptyWindow.body.charts.revenueTrendsChart.length, 0);
  });

  await t.test('QA-03: 3D Room creation, dimension update, multi-furniture PBR/rotation Save & Sync roundtrip persists exactly', async () => {
    // 1. Create a new room
    const createRoom = await req(`/api/projects/${projectId}/rooms`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'QA Master Suite 3D',
        roomType: 'Bedroom',
        lengthFt: 20,
        widthFt: 16,
        heightFt: 11,
        wallColor: '#F7F5F0',
        floorColor: '#B89A70'
      })
    }, adminToken);
    assert.equal(createRoom.status, 201);
    createdRoomId = createRoom.body.id;

    // 2. Update room dimensions via PUT
    const updRoom = await req(`/api/projects/${projectId}/rooms/${createdRoomId}`, {
      method: 'PUT',
      body: JSON.stringify({ lengthFt: 22, widthFt: 17, heightFt: 12 })
    }, adminToken);
    assert.equal(updRoom.status, 200);
    assert.equal(updRoom.body.lengthFt, 22);
    assert.equal(updRoom.body.widthFt, 17);
    assert.equal(updRoom.body.heightFt, 12);

    // 3. Save 3D layout with independent furniture rotations (X/Y/Z), independent texture rotations (0/45/90/180/270), and full PBR settings
    const items = [
      {
        id: 'qa-wardrobe-1',
        type: 'wardrobe',
        name: 'Sliding Wardrobe',
        category: 'Carpentry',
        xFt: 1.5,
        yFt: 1.0,
        wFt: 8.0,
        dFt: 2.2,
        hFt: 8.0,
        rot: 90,
        rotX: 0,
        rotY: 90,
        rotZ: 5,
        color: '#7A5C3E',
        accentColor: '#D4A76A',
        textureType: 'wood',
        accentTextureType: 'metal',
        textureRotation: 45,
        accentTextureRotation: 90,
        textureScale: 2.0,
        roughness: 0.35,
        metalness: 0.15,
        bumpStrength: 0.6,
        normalMap: true,
        opacity: 1
      },
      {
        id: 'qa-sofa-2',
        type: 'sofa',
        name: 'Sofa',
        category: 'Furniture',
        xFt: 7.0,
        yFt: 9.0,
        wFt: 7.5,
        dFt: 3.2,
        hFt: 3.0,
        rot: 180,
        rotX: 10,
        rotY: 180,
        rotZ: 0,
        color: '#5F7161',
        accentColor: '#242321',
        textureType: 'fabric',
        accentTextureType: 'wood',
        textureRotation: 270,
        textureScale: 1.5,
        roughness: 0.9,
        metalness: 0.0,
        bumpStrength: 0.4,
        normalMap: false,
        opacity: 0.85
      }
    ];

    const saveDesign = await req(`/api/projects/${projectId}/designs`, {
      method: 'POST',
      body: JSON.stringify({
        roomId: createdRoomId,
        title: 'QA 3D Full Persistence Test',
        status: 'SUBMITTED',
        canvasData: {
          roomId: createdRoomId,
          roomName: 'QA Master Suite 3D',
          roomLengthFt: 24,
          roomWidthFt: 18,
          wallHeightFt: 11.5,
          floorTexture: 'marble',
          floorTextureRotation: 180,
          floorTextureScale: 1.5,
          wallColor: '#EFECE6',
          floorColor: '#D8CFC2',
          items
        }
      })
    }, adminToken);
    assert.equal(saveDesign.status, 201);

    // 4. Sync 3D components to DesignComponent table (authorized admin / assigned designer)
    const syncRes = await req(`/api/projects/${projectId}/components/sync`, {
      method: 'POST',
      body: JSON.stringify({ items })
    }, adminToken);
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.body.length, 2);

    // 5. Re-fetch project as a fresh reload and assert exact restoration
    const reloaded = await req(`/api/projects/${projectId}`, {}, adminToken);
    assert.equal(reloaded.status, 200);
    const latestDesign = reloaded.body.designs[0];
    assert.equal(latestDesign.title, 'QA 3D Full Persistence Test');
    assert.equal(latestDesign.canvasData.roomLengthFt, 24);
    assert.equal(latestDesign.canvasData.roomWidthFt, 18);
    assert.equal(latestDesign.canvasData.wallHeightFt, 11.5);
    assert.equal(latestDesign.canvasData.floorTexture, 'marble');
    assert.equal(latestDesign.canvasData.floorTextureRotation, 180);

    const rWardrobe = latestDesign.canvasData.items.find((i) => i.id === 'qa-wardrobe-1');
    const rSofa = latestDesign.canvasData.items.find((i) => i.id === 'qa-sofa-2');
    assert.ok(rWardrobe && rSofa);
    assert.equal(rWardrobe.rotY, 90);
    assert.equal(rWardrobe.rotZ, 5);
    assert.equal(rWardrobe.textureRotation, 45);
    assert.equal(rWardrobe.roughness, 0.35);
    assert.equal(rWardrobe.metalness, 0.15);
    assert.equal(rWardrobe.bumpStrength, 0.6);
    assert.equal(rWardrobe.normalMap, true);
    assert.equal(rSofa.rotX, 10);
    assert.equal(rSofa.rotY, 180);
    assert.equal(rSofa.textureRotation, 270);
    assert.equal(rSofa.opacity, 0.85);

    // Verify linked Room table was also updated during design save
    const persistedRoom = reloaded.body.rooms.find((r) => r.id === createdRoomId);
    assert.equal(persistedRoom.lengthFt, 24);
    assert.equal(persistedRoom.widthFt, 18);
    assert.equal(persistedRoom.heightFt, 11.5);

    // Clean up test room
    const delRoom = await req(`/api/projects/${projectId}/rooms/${createdRoomId}`, { method: 'DELETE' }, adminToken);
    assert.equal(delRoom.status, 200);
  });

  await t.test('QA-04: API validation and RBAC checks reject bad inputs, missing passwords, and invalid IDs', async () => {
    // Negative room dimensions rejected with 400
    const badRoom = await req(`/api/projects/${projectId}/rooms`, {
      method: 'POST',
      body: JSON.stringify({ name: 'Invalid Room', lengthFt: -5, widthFt: 0, heightFt: 10 })
    }, adminToken);
    assert.equal(badRoom.status, 400);

    // Non-existent room update rejected with 404
    const missingRoom = await req(`/api/projects/${projectId}/rooms/nonexistent-room-id`, {
      method: 'PUT',
      body: JSON.stringify({ lengthFt: 15 })
    }, adminToken);
    assert.equal(missingRoom.status, 404);

    // Employee creation without password rejected with 400 (no default Password123! fallback)
    const noPassEmp = await req('/api/employees', {
      method: 'POST',
      body: JSON.stringify({ name: 'QA Staff NoPass', email: `nopass_${Date.now()}@dezinestreet.com`, role: 'DESIGNER' })
    }, adminToken);
    assert.equal(noPassEmp.status, 400);

    // Cross-project component sync denied for customer if project does not belong to them (or invalid ID returns 404)
    const badSync = await req('/api/projects/nonexistent-project-id/components/sync', {
      method: 'POST',
      body: JSON.stringify({ items: [] })
    }, customerToken);
    assert.equal(badSync.status, 404);
  });
});
