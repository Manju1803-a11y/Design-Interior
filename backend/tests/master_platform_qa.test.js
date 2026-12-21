import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_API_URL || 'http://localhost:4000';

async function req(path, options = {}, token = null) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function login(email, portal = 'admin') {
  const res = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Password123!', portal })
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  return res.body;
}

test('MASTER PROMPT QA — AI 2D/3D Scene Modification, Undo, 14 Styles & Independent Q1/Q2/Q3 Costing', async (t) => {
  const admin = await login('admin@example.com', 'admin');
  const cust = await login('customer@example.com', 'customer');
  const dash = await req('/api/dashboard', {}, admin.token);
  const project = dash.body.projects?.[0];
  assert.ok(project?.id);

  await t.test('M-QA-01: All 14 Interior Design Styles are exposed via /api/design/styles/library', async () => {
    const res = await req('/api/design/styles/library', {}, admin.token);
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 14);
    const names = res.body.map((s) => s.name);
    for (const expected of ['Modern', 'Japandi', 'Bohemian', 'Art Deco', 'Traditional Indian', 'Organic Modern', 'Coastal']) {
      assert.ok(names.includes(expected), `Missing style: ${expected}`);
    }
  });

  await t.test('M-QA-02: AI natural-language instruction modifies actual 2D/3D DesignVersion in DB & supports Undo', async () => {
    const mod1 = await req('/api/design/apply-instruction', {
      method: 'POST',
      body: JSON.stringify({
        projectId: project.id,
        instruction: 'Change the wall colour to beige, add wooden flooring, and replace the existing sofa with an L-shaped sofa.'
      })
    }, admin.token);
    assert.equal(mod1.status, 201);
    assert.equal(mod1.body.applied, true);
    assert.equal(mod1.body.canvasData.wallColor, '#E8DFD1');
    assert.equal(mod1.body.canvasData.floorTexture, 'wood');
    assert.ok(mod1.body.canvasData.items.some((i) => i.type === 'sectional'), 'L-shaped sectional must exist in 2D/3D items');
    assert.ok(mod1.body.updatedCost > 0);

    const undo = await req(`/api/design/undo/${project.id}`, { method: 'POST', body: '{}' }, admin.token);
    assert.equal(undo.status, 200);
    assert.ok(undo.body.restored?.id);
  });

  await t.test('M-QA-03: AI Chatbot (/api/ai/chat) executes live 2D/3D scene modification for customer project', async () => {
    const custProjects = (await req('/api/projects', {}, cust.token)).body;
    const custProj = custProjects[0];
    const chat = await req('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({
        projectId: custProj.id,
        message: 'Add a false ceiling with LED strip lighting and change wall colour to sage green.'
      })
    }, cust.token);
    assert.equal(chat.status, 200);
    assert.equal(chat.body.sceneUpdate?.applied, true);
    assert.equal(chat.body.sceneUpdate?.canvasData?.wallColor, '#87A96B');
    assert.equal(chat.body.sceneUpdate?.canvasData?.hasLedCove, true);
  });

  await t.test('M-QA-04: Q1 (Standard), Q2 (Premium), and Q3 (Luxury) calculate independently with distinct material & labour rates', async () => {
    const res = await req(`/api/costing/${project.id}`, {}, admin.token);
    assert.equal(res.status, 200);
    assert.equal(res.body.packages.length, 3);
    const [q1, q2, q3] = res.body.packages;

    assert.equal(q1.code, 'Q1');
    assert.equal(q2.code, 'Q2');
    assert.equal(q3.code, 'Q3');
    assert.notEqual(q1.materialSpec, q2.materialSpec);
    assert.notEqual(q2.materialSpec, q3.materialSpec);
    assert.ok(q1.materialCost < q2.materialCost && q2.materialCost < q3.materialCost, 'Independent material costs must increase Q1 < Q2 < Q3');
    assert.ok(q1.labourCost < q2.labourCost && q2.labourCost < q3.labourCost, 'Independent labour costs must increase Q1 < Q2 < Q3');
    assert.ok(q1.finalValue < q2.finalValue && q2.finalValue < q3.finalValue, 'Final totals must increase Q1 < Q2 < Q3');

    // Verify it is NOT a flat multiplier across both material and labour
    const matRatio = q2.materialCost / q1.materialCost;
    const labRatio = q2.labourCost / q1.labourCost;
    assert.notEqual(Number(matRatio.toFixed(2)), Number(labRatio.toFixed(2)), 'Material and labour ratios should differ (independent pricing, not flat multiplier)');
  });
});
