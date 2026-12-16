import test from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { processAiChat } from '../src/services/aiAgentService.js';

const BASE = process.env.TEST_API_URL || 'http://localhost:4000';
const prisma = new PrismaClient();

async function req(path, options = {}, token = null) {
  const headers = { ...(options.headers || {}) };
  if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, body };
}

async function login(email, portal = 'customer') {
  const res = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Password123!', portal })
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body;
}

test('DEZINE STREET AI Assistant — Security, RBAC, Persistence, Fallback & OpenAI Mock Suite', async (t) => {
  const custA = await login('customer@example.com', 'customer'); // Priya Sharma
  const custB = await login('rahul.customer@example.com', 'customer'); // Rahul Mehta
  const admin = await login('admin@example.com', 'admin');
  const pm = await login('pm@example.com', 'admin');

  const custAProjects = (await req('/api/projects', {}, custA.token)).body;
  const custBProjects = (await req('/api/projects', {}, custB.token)).body;
  assert.ok(custAProjects.length >= 1, 'Customer A must have at least 1 project');
  assert.ok(custBProjects.length >= 1, 'Customer B must have at least 1 project');

  const projA = custAProjects[0];
  const projB = custBProjects[0];
  let custASessionId = null;

  await t.test('AI-01: Unauthenticated AI requests return 401', async () => {
    const r1 = await req('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message: 'Hello' }) });
    assert.equal(r1.status, 401);
    const r2 = await req('/api/ai/sessions');
    assert.equal(r2.status, 401);
  });

  await t.test('AI-02: Empty or whitespace-only message returns 400', async () => {
    const r1 = await req('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message: '' }) }, custA.token);
    assert.equal(r1.status, 400);
    const r2 = await req('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message: '   \n\t  ' }) }, custA.token);
    assert.equal(r2.status, 400);
  });

  await t.test('AI-03: Excessively long message (>2000 chars) is rejected with 400', async () => {
    const longMsg = 'A'.repeat(2001);
    const r = await req('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message: longMsg }) }, custA.token);
    assert.equal(r.status, 400);
  });

  await t.test('AI-04 & AI-13: Authenticated user can submit a question (local fallback works without API key)', async () => {
    const r = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Compare BWP plywood and HDHMR' }) },
      custA.token
    );
    assert.equal(r.status, 200);
    assert.ok(r.body.reply.length > 20);
    assert.ok(r.body.sessionId);
    assert.ok(r.body.provider);
    assert.ok(r.body.model);
  });

  await t.test('AI-05: Customer can access their own project context', async () => {
    const r = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Explain my project BOQ', projectId: projA.id }) },
      custA.token
    );
    assert.equal(r.status, 200);
    assert.ok(r.body.reply.includes(projA.name));
    custASessionId = r.body.sessionId;
  });

  await t.test('AI-06: Customer cannot access another customer project (returns 403)', async () => {
    const r = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Explain project BOQ', projectId: projB.id }) },
      custA.token
    );
    assert.equal(r.status, 403);
  });

  await t.test('AI-07: Invalid or non-existent project ID is rejected (404 / 400)', async () => {
    const rNotFound = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Hello', projectId: 'non_existent_proj_12345' }) },
      custA.token
    );
    assert.equal(rNotFound.status, 404);

    const rInvalid = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Hello', projectId: 'bad$id!' }) },
      custA.token
    );
    assert.equal(rInvalid.status, 400);
  });

  await t.test('AI-08: ChatSession is restricted to its owner (403 for other user)', async () => {
    assert.ok(custASessionId);
    const rGet = await req(`/api/ai/sessions/${custASessionId}`, {}, custB.token);
    assert.equal(rGet.status, 403);

    const rPost = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Continue', sessionId: custASessionId }) },
      custB.token
    );
    assert.equal(rPost.status, 403);
  });

  await t.test('AI-09: Session cannot be reused with another project (400)', async () => {
    const r = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Switch project', projectId: '', sessionId: custASessionId }) },
      custA.token
    );
    assert.equal(r.status, 400);
  });

  await t.test('AI-10 & AI-19: Consecutive messages save to ChatSession and history is retrievable', async () => {
    const r2 = await req(
      '/api/ai/chat',
      {
        method: 'POST',
        body: JSON.stringify({
          message: 'Summarise my project progress',
          projectId: projA.id,
          sessionId: custASessionId
        })
      },
      custA.token
    );
    assert.equal(r2.status, 200);
    assert.equal(r2.body.sessionId, custASessionId);

    const listRes = await req('/api/ai/sessions', {}, custA.token);
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.some((s) => s.id === custASessionId));

    const detailRes = await req(`/api/ai/sessions/${custASessionId}`, {}, custA.token);
    assert.equal(detailRes.status, 200);
    assert.ok(detailRes.body.messages.length >= 4);
  });

  await t.test('AI-11: New conversation creates a separate session', async () => {
    const rNew = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Suggest a modular kitchen design', projectId: projA.id }) },
      custA.token
    );
    assert.equal(rNew.status, 200);
    assert.notEqual(rNew.body.sessionId, custASessionId);
  });

  await t.test('AI-12 & AI-14: OpenAI integration works when configured and reports failures safely', async () => {
    const origFetch = globalThis.fetch;
    const origKey = process.env.OPENAI_API_KEY;
    const origModel = process.env.OPENAI_MODEL;

    try {
      process.env.OPENAI_API_KEY = 'sk-test-mock-key-never-real';
      process.env.OPENAI_MODEL = 'gpt-4o-mini';

      // Mock successful OpenAI response
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: 'Mocked OpenAI architectural guidance.' } }]
        })
      });

      const okRes = await processAiChat({
        user: admin.user,
        body: { message: 'Recommend bedroom lighting' },
        prisma
      });
      assert.equal(okRes.provider, 'openai');
      assert.equal(okRes.model, 'gpt-4o-mini');
      assert.equal(okRes.reply, 'Mocked OpenAI architectural guidance.');

      // Mock OpenAI 500 failure without exposing the API key
      globalThis.fetch = async () => ({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: 'Upstream failure' } })
      });

      await assert.rejects(
        processAiChat({ user: admin.user, body: { message: 'Compare BWP plywood and HDHMR' }, prisma }),
        (err) => err.status === 502 && !err.message.includes('sk-test-mock-key')
      );
    } finally {
      globalThis.fetch = origFetch;
      if (origKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = origKey;
      if (origModel === undefined) delete process.env.OPENAI_MODEL;
      else process.env.OPENAI_MODEL = origModel;
    }
  });

  await t.test('AI-16 & AI-17: Role-based access restrictions & no sensitive data leakage', async () => {
    const custLabour = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Show labour attendance and worker payroll', projectId: projA.id }) },
      custA.token
    );
    assert.equal(custLabour.status, 200);
    assert.ok(/restricted/i.test(custLabour.body.reply));
    assert.ok(!custLabour.body.reply.includes('Password123!'));
    assert.ok(!custLabour.body.reply.includes('Rahul Mehta'));

    const pmProjects = (await req('/api/projects', {}, pm.token)).body;
    const pmProjectId = pmProjects[0]?.id || projA.id;
    const pmLabour = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Show labour requirements and attendance', projectId: pmProjectId }) },
      pm.token
    );
    assert.equal(pmLabour.status, 200);
    assert.ok(!/Access Restricted/i.test(pmLabour.body.reply));
  });

  await t.test('AI-15: AI-specific rate limiting enforces 429 on burst requests', async () => {
    // Create an isolated temporary user via admin so we don't exhaust shared user limits
    const uniq = Date.now();
    const email = `airate.${uniq}@example.com`;
    const created = await req(
      '/api/rbac/users',
      {
        method: 'POST',
        body: JSON.stringify({ name: 'Rate Limit Tester', email, password: 'Password123!', role: 'CUSTOMER' })
      },
      admin.token
    );
    assert.equal(created.status, 201);
    const rateUser = await login(email, 'customer');

    let hit429 = false;
    for (let i = 0; i < 30; i += 1) {
      const r = await req(
        '/api/ai/chat',
        { method: 'POST', body: JSON.stringify({ message: `Ping ${i}` }) },
        rateUser.token
      );
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true, 'Expected AI rate limiter to return HTTP 429');
  });
});
