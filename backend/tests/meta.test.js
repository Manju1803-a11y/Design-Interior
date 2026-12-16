import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  encryptSecret,
  decryptSecret,
  signOAuthState,
  verifyOAuthState,
  verifyMetaWebhookSignature,
  sanitizeIntegration
} from '../src/utils/metaCrypto.js';
import { mapMetaLeadToCrm } from '../src/services/metaGraphService.js';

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

test('Meta Lead Ads Crypto, Mapping, API, Webhook, Security & DB Suite', async (t) => {
  await t.test('M1. AES-256-GCM token encryption, OAuth CSRF state & token redaction', () => {
    const secret = 'EAAG_super_secret_meta_access_token_123';
    const enc = encryptSecret(secret);
    assert.ok(enc && enc.startsWith('v1:'));
    assert.notEqual(enc, secret);
    assert.equal(decryptSecret(enc), secret);

    const state = signOAuthState({ userId: 'usr_1', businessScope: 'default' });
    const valid = verifyOAuthState(state);
    assert.equal(valid.valid, true);
    assert.equal(valid.payload.userId, 'usr_1');

    const tampered = verifyOAuthState(`${state}x`);
    assert.equal(tampered.valid, false);

    const sanitized = sanitizeIntegration({
      id: 'int_1',
      accountName: 'Dezine Street',
      encryptedAccessToken: enc,
      pages: [{ pageId: 'pg_1', pageName: 'Page 1', encryptedPageToken: enc }]
    });
    assert.equal(sanitized.encryptedAccessToken, undefined);
    assert.equal(sanitized.hasToken, true);
    assert.equal(sanitized.pages[0].encryptedPageToken, undefined);
    assert.equal(sanitized.pages[0].hasPageToken, true);
  });

  await t.test('M2. Dynamic Meta Instant Form field mapping & zero fake budget rule', () => {
    const mapped = mapMetaLeadToCrm({
      id: 'lg_test_1',
      created_time: '2026-12-04T06:00:00.000Z',
      platform: 'IG',
      campaign_name: 'IG Reels Modular',
      field_data: [
        { name: 'full_name', values: ['  Riya Kapoor  '] },
        { name: 'work_email', values: ['  RIYA.K@Example.COM '] },
        { name: 'phone_number', values: ['+91 98765 43210'] },
        { name: 'city', values: ['Pune'] },
        { name: 'custom_question_timeline', values: ['Within 60 days'] }
      ]
    }, { custom_question_timeline: 'notes' });

    assert.equal(mapped.name, 'Riya Kapoor');
    assert.equal(mapped.email, 'riya.k@example.com');
    assert.equal(mapped.normalizedPhone, '9876543210');
    assert.equal(mapped.sourcePlatform, 'INSTAGRAM');
    assert.equal(mapped.budget, 0);
    assert.ok(mapped.notes.includes('Within 60 days'));
  });

  await t.test('M3. Webhook HMAC-SHA256 signature verification helper', () => {
    const body = JSON.stringify({ object: 'page', entry: [] });
    const secret = 'test_app_secret';
    const sig = `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
    assert.equal(verifyMetaWebhookSignature(body, sig, secret).valid, true);
    assert.equal(verifyMetaWebhookSignature(body, 'sha256=deadbeef', secret).valid, false);
    assert.equal(verifyMetaWebhookSignature(body, '', secret).valid, false);
  });

  // Authenticate Admin & Customer for API tests
  const adminRes = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@example.com', password: 'Password123!', portal: 'admin' })
  });
  assert.equal(adminRes.status, 200);
  const adminToken = adminRes.body.token;

  const custRes = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'customer@example.com', password: 'Password123!', portal: 'customer' })
  });
  assert.equal(custRes.status, 200);
  const custToken = custRes.body.token;

  await t.test('M4. RBAC blocks unauthenticated and Customer access to Meta endpoints', async () => {
    const r1 = await req('/api/meta/status');
    assert.equal(r1.status, 401);
    const r2 = await req('/api/meta/status', {}, custToken);
    assert.equal(r2.status, 403);
    const r3 = await req('/api/meta/oauth/start', { method: 'POST', body: JSON.stringify({ sandboxDemo: true }) }, custToken);
    assert.equal(r3.status, 403);
  });

  await t.test('M5. Webhook GET challenge & POST signature protection', async () => {
    const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN || 'dezine-street-meta-verify';
    const good = await req(`/api/meta/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verifyToken)}&hub.challenge=123456`);
    assert.equal(good.status, 200);
    assert.equal(String(good.body), '123456');

    const bad = await req('/api/meta/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123');
    assert.equal(bad.status, 403);

    const unsignedPost = await req('/api/meta/webhook', {
      method: 'POST',
      body: JSON.stringify({ object: 'page', entry: [] })
    });
    assert.equal(unsignedPost.status, 403);
  });

  await t.test('M6. Sandbox OAuth connect, status token redaction, mapping, preview, import & duplicate protection', async () => {
    const conn = await req('/api/meta/oauth/start', {
      method: 'POST',
      body: JSON.stringify({ sandboxDemo: true })
    }, adminToken);
    assert.equal(conn.status, 200);
    assert.equal(conn.body.integration.connectionStatus, 'SANDBOX_DEMO');
    assert.equal(conn.body.integration.encryptedAccessToken, undefined);

    const status = await req('/api/meta/status', {}, adminToken);
    assert.equal(status.status, 200);
    assert.ok(status.body.integration.pages.length >= 2);
    assert.equal(status.body.integration.encryptedAccessToken, undefined);

    const mapRes = await req('/api/meta/mappings', {
      method: 'PUT',
      body: JSON.stringify({ mappings: { estimated_area: 'areaSqft', work_email: 'email' } })
    }, adminToken);
    assert.equal(mapRes.status, 200);
    assert.equal(mapRes.body.customMappings.estimated_area, 'areaSqft');

    const prev = await req('/api/meta/leads/preview', {
      method: 'POST',
      body: JSON.stringify({ pageId: 'pg_ds_blr_101', importFilter: 'ALL' })
    }, adminToken);
    assert.equal(prev.status, 200);
    assert.ok(prev.body.leads.length >= 2);

    // Import unique synthetic Meta lead + one invalid lead to verify failed record + retry
    const uniq = Date.now();
    const metaLeadId = `meta_test_${uniq}`;
    const imp = await req('/api/meta/leads/import', {
      method: 'POST',
      body: JSON.stringify({
        leads: [
          {
            metaLeadId,
            metaPageId: 'pg_ds_blr_101',
            metaFormId: 'frm_luxury_villa_2026',
            sourcePlatform: 'INSTAGRAM',
            campaign: 'Q4 Luxury Villa',
            formName: 'Luxury Villa Form',
            pageName: 'DEZINE STREET Bengaluru',
            name: `Meta Test Lead ${uniq}`,
            email: `metalead.${uniq}@example.com`,
            phone: `98111${String(uniq).slice(-5)}`,
            city: 'Bengaluru',
            propertyType: 'Villa',
            areaSqft: 2800,
            budget: 0,
            action: 'CREATE_NEW'
          },
          {
            metaLeadId: `meta_bad_${uniq}`,
            name: '',
            email: 'invalid-email',
            action: 'CREATE_NEW'
          }
        ]
      })
    }, adminToken);
    assert.equal(imp.status, 201);
    assert.equal(imp.body.importedCount, 1);
    assert.equal(imp.body.failedCount, 1);

    // Re-importing same metaLeadId must skip without creating duplicate
    const impDup = await req('/api/meta/leads/import', {
      method: 'POST',
      body: JSON.stringify({
        leads: [
          {
            metaLeadId,
            name: `Meta Test Lead ${uniq}`,
            email: `metalead.${uniq}@example.com`,
            action: 'CREATE_NEW'
          }
        ]
      })
    }, adminToken);
    assert.equal(impDup.status, 201);
    assert.equal(impDup.body.importedCount, 0);
    assert.equal(impDup.body.skippedCount, 1);

    // Check CRM leads list includes imported Meta lead
    const crmLeads = await req(`/api/crm/leads?search=${encodeURIComponent(`metalead.${uniq}`)}`, {}, adminToken);
    assert.equal(crmLeads.status, 200);
    assert.equal(crmLeads.body.length, 1);
    assert.equal(crmLeads.body[0].source, 'Meta');
    assert.equal(crmLeads.body[0].sourcePlatform, 'INSTAGRAM');
    assert.equal(crmLeads.body[0].stage, 'NEW');

    // History & CSV error export
    const hist = await req('/api/meta/history', {}, adminToken);
    assert.equal(hist.status, 200);
    assert.ok(hist.body.length >= 2);
    const errCsv = await req(`/api/meta/history/${imp.body.syncLog.id}/errors`, {}, adminToken);
    assert.equal(errCsv.status, 200);
    assert.ok(String(errCsv.body).includes(`meta_bad_${uniq}`));

    // Privacy deletion anonymization
    const priv = await req('/api/meta/privacy/delete-contact', {
      method: 'POST',
      body: JSON.stringify({ metaLeadId })
    }, adminToken);
    assert.equal(priv.status, 200);
    assert.equal(priv.body.anonymizedCount, 1);
  });
});
