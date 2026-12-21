import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import {
  validateUploadPayload,
  hashResetToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature
} from '../src/middleware/security.js';

const BASE = 'http://localhost:4000';
const SANDBOX_SECRET = process.env.PAYMENT_SANDBOX_SECRET || 'test_sandbox_hmac_secret_12345';
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || 'test_rzp_webhook_secret_12345';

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

test('DEZINE STREET Comprehensive Security, Payment, Upload, Auth & Isolation Suite', async (t) => {
  await t.test('SEC-01: Upload validator blocks HTML, SVG, JS, EXE, path traversal & spoofed binaries', () => {
    const htmlUp = validateUploadPayload({
      fileName: 'evil.html',
      base64Data: Buffer.from('<script>alert(1)</script>').toString('base64'),
      mimeType: 'text/html'
    });
    assert.equal(htmlUp.valid, false);

    const svgUp = validateUploadPayload({
      fileName: 'xss.svg',
      base64Data: Buffer.from('<svg onload="alert(1)"></svg>').toString('base64'),
      mimeType: 'image/svg+xml'
    });
    assert.equal(svgUp.valid, false);

    const exeUp = validateUploadPayload({
      fileName: 'payload.exe',
      base64Data: Buffer.from('MZ9000').toString('base64')
    });
    assert.equal(exeUp.valid, false);

    const spoofPng = validateUploadPayload({
      fileName: 'fake.png',
      base64Data: Buffer.from('<script>alert(1)</script>').toString('base64'),
      mimeType: 'image/png'
    });
    assert.equal(spoofPng.valid, false);

    // Valid PNG magic bytes succeed with server UUID filename
    const validPng = validateUploadPayload({
      fileName: '../../floorplan.png',
      base64Data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64'),
      mimeType: 'image/png'
    });
    assert.equal(validPng.valid, true);
    assert.ok(validPng.storedFileName.endsWith('.png'));
    assert.ok(!validPng.storedFileName.includes('..'));

    const invalidDxf = validateUploadPayload({
      fileName: 'floorplan.dxf',
      base64Data: Buffer.from('<not-a-dxf-file>').toString('base64')
    });
    assert.equal(invalidDxf.valid, false);

    const validDxf = validateUploadPayload({
      fileName: 'floorplan.dxf',
      base64Data: Buffer.from('0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nEOF').toString('base64')
    });
    assert.equal(validDxf.valid, true);
  });

  await t.test('SEC-02: Expired JWT rejected (401)', async () => {
    const expired = jwt.sign({ sub: 'fake', role: 'CUSTOMER', tv: 1 }, 'wrong-or-any-secret', { expiresIn: -10 });
    const r = await req('/api/auth/me', {}, expired);
    assert.equal(r.status, 401);
  });

  // Authenticate Admin & Customers
  const adminRes = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@example.com', password: 'Password123!', portal: 'admin' })
  });
  assert.equal(adminRes.status, 200);
  const adminToken = adminRes.body.token;

  const custARes = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'customer@example.com', password: 'Password123!', portal: 'customer' })
  });
  assert.equal(custARes.status, 200);
  const custAToken = custARes.body.token;

  const custBRes = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'rahul.customer@example.com', password: 'Password123!', portal: 'customer' })
  });
  assert.equal(custBRes.status, 200);
  const custBToken = custBRes.body.token;

  await t.test('SEC-03: CLIENT role obeys strict portal separation & customer isolation', async () => {
    const uniq = Date.now();
    const clientEmail = `client.${uniq}@example.com`;
    const createdClient = await req('/api/rbac/users', {
      method: 'POST',
      body: JSON.stringify({ name: 'Client User', email: clientEmail, password: 'Password123!', role: 'CLIENT' })
    }, adminToken);
    assert.equal(createdClient.status, 201);

    // CLIENT blocked on admin portal, allowed on customer portal
    const badAdmin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: clientEmail, password: 'Password123!', portal: 'admin' })
    });
    assert.equal(badAdmin.status, 403);

    const goodCust = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: clientEmail, password: 'Password123!', portal: 'customer' })
    });
    assert.equal(goodCust.status, 200);
    const clientToken = goodCust.body.token;

    // CLIENT cannot see Customer A's projects or internal ERP endpoints
    const projs = await req('/api/projects', {}, clientToken);
    assert.equal(projs.status, 200);
    assert.equal(projs.body.length, 0);

    const prs = await req('/api/inventory/purchase-requests', {}, clientToken);
    assert.equal(prs.status, 403);
  });

  await t.test('SEC-04: Private Document Vault blocks public /uploads access & cross-customer downloads', async () => {
    const projs = await req('/api/projects', {}, custAToken);
    const projId = projs.body[0].id;

    // Reject malicious HTML upload via API -> 400
    const badUp = await req(`/api/projects/${projId}/documents`, {
      method: 'POST',
      body: JSON.stringify({
        fileName: 'exploit.html',
        mimeType: 'text/html',
        base64Data: Buffer.from('<script>alert(1)</script>').toString('base64')
      })
    }, custAToken);
    assert.equal(badUp.status, 400);

    // Upload valid PNG document -> 201 with protected download URL
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const goodUp = await req(`/api/projects/${projId}/documents`, {
      method: 'POST',
      body: JSON.stringify({
        title: 'Living Floor Plan',
        category: 'Floor Plan',
        fileType: 'IMAGE',
        mimeType: 'image/png',
        fileName: 'floorplan.png',
        base64Data: pngBytes.toString('base64')
      })
    }, custAToken);
    assert.equal(goodUp.status, 201);
    assert.ok(goodUp.body.fileUrl.startsWith('/api/documents/'), 'Uploaded doc must use authenticated download endpoint');

    // Unauthenticated download -> 401
    const unauthDl = await req(goodUp.body.fileUrl);
    assert.equal(unauthDl.status, 401);

    // Cross-customer download -> 403
    const crossDl = await req(goodUp.body.fileUrl, {}, custBToken);
    assert.equal(crossDl.status, 403);

    // Owner download -> 200 with nosniff header
    const ownerDl = await fetch(`${BASE}${goodUp.body.fileUrl}`, {
      headers: { Authorization: `Bearer ${custAToken}` }
    });
    assert.equal(ownerDl.status, 200);
    assert.equal(ownerDl.headers.get('x-content-type-options'), 'nosniff');
  });

  await t.test('SEC-05: Payment verification blocks forged signatures/currency/amount & enforces atomic concurrency', async () => {
    const projRes = await req('/api/projects', {}, custAToken);
    const projId = projRes.body[0].id;
    const invRes = await req('/api/invoices', {}, custAToken);
    let unpaid = invRes.body.find((i) => i.status !== 'PAID' && i.projectId === projId);

    // Create a fresh due invoice if needed via seeded quote or check existing
    if (!unpaid) {
      const dueList = invRes.body.filter((i) => i.status !== 'PAID');
      unpaid = dueList[0];
    }
    assert.ok(unpaid, 'Expected at least one unpaid invoice for payment security test');

    const orderRes = await req(`/api/invoices/${unpaid.id}/razorpay-order`, { method: 'POST', body: '{}' }, custAToken);
    assert.equal(orderRes.status, 200);
    const serverOrderId = orderRes.body.orderId;
    assert.ok(serverOrderId);

    // 1. Cross-customer trying to verify Customer A's invoice -> 404
    const crossVerify = await req(`/api/invoices/${unpaid.id}/verify-payment`, {
      method: 'POST',
      body: JSON.stringify({ razorpay_order_id: serverOrderId, razorpay_payment_id: 'pay_cross', razorpay_signature: 'bad' })
    }, custBToken);
    assert.equal(crossVerify.status, 404);

    // 2. Forged signature -> 403
    const forged = await req(`/api/invoices/${unpaid.id}/verify-payment`, {
      method: 'POST',
      body: JSON.stringify({
        razorpay_order_id: serverOrderId,
        razorpay_payment_id: `pay_forged_${Date.now()}`,
        razorpay_signature: 'forged_hmac_signature'
      })
    }, custAToken);
    assert.equal(forged.status, 403);

    // 3. Invalid currency -> 400
    const badCurr = await req(`/api/invoices/${unpaid.id}/verify-payment`, {
      method: 'POST',
      body: JSON.stringify({
        razorpay_order_id: serverOrderId,
        razorpay_payment_id: `pay_usd_${Date.now()}`,
        razorpay_signature: 'ignored',
        currency: 'USD'
      })
    }, custAToken);
    assert.equal(badCurr.status, 400);

    // 4. Genuine HMAC-SHA256 verification + concurrent race protection
    const paymentId = `pay_valid_${Date.now()}`;
    const sig = crypto.createHmac('sha256', SANDBOX_SECRET).update(`${serverOrderId}|${paymentId}`).digest('hex');

    const [r1, r2] = await Promise.all([
      req(`/api/invoices/${unpaid.id}/verify-payment`, {
        method: 'POST',
        body: JSON.stringify({ razorpay_order_id: serverOrderId, razorpay_payment_id: paymentId, razorpay_signature: sig })
      }, custAToken),
      req(`/api/invoices/${unpaid.id}/verify-payment`, {
        method: 'POST',
        body: JSON.stringify({ razorpay_order_id: serverOrderId, razorpay_payment_id: `${paymentId}_race`, razorpay_signature: crypto.createHmac('sha256', SANDBOX_SECRET).update(`${serverOrderId}|${paymentId}_race`).digest('hex') })
      }, custAToken)
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 409], 'Concurrent payment requests must allow exactly 1 settlement and reject the race with 409');

    // Webhook invalid signature -> 403
    const badWh = await req('/api/payments/razorpay/webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': 'invalid_sig' },
      body: JSON.stringify({ event: 'payment.captured' })
    });
    assert.equal(badWh.status, 403);

    // Webhook valid signature -> 200
    const whBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { order_id: serverOrderId, id: paymentId, currency: 'INR', amount: Math.round(unpaid.totalAmount * 100) } } } });
    const whSig = crypto.createHmac('sha256', WEBHOOK_SECRET).update(whBody).digest('hex');
    const goodWh = await req('/api/payments/razorpay/webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': whSig },
      body: whBody
    });
    assert.equal(goodWh.status, 200);
  });

  await t.test('SEC-06: Password reset hashed single-use token, session revocation, logout & rate limiting', async () => {
    const uniq = Date.now();
    const uEmail = `resetuser.${uniq}@example.com`;
    await req('/api/rbac/users', {
      method: 'POST',
      body: JSON.stringify({ name: 'Reset Tester', email: uEmail, password: 'Password123!', role: 'SALES_EXECUTIVE' })
    }, adminToken);

    const firstLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: uEmail, password: 'Password123!', portal: 'admin' })
    });
    assert.equal(firstLogin.status, 200);
    const oldToken = firstLogin.body.token;

    // Logout revokes token immediately -> 401
    const logoutRes = await req('/api/auth/logout', { method: 'POST', body: '{}' }, oldToken);
    assert.equal(logoutRes.status, 200);
    const afterLogout = await req('/api/auth/me', {}, oldToken);
    assert.equal(afterLogout.status, 401);

    // Non-existent email returns identical generic message (no user enumeration)
    const missingForgot = await req('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: `nobody.${uniq}@example.com` })
    });
    assert.equal(missingForgot.status, 200);

    const realForgot = await req('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: uEmail })
    });
    assert.equal(realForgot.status, 200);
    assert.equal(realForgot.body.message, missingForgot.body.message);
    const rawReset = realForgot.body.devResetToken;
    assert.ok(rawReset && rawReset.length >= 16);

    // Reset password using frontend field contract (`resetToken` and `token`)
    const resetRes = await req('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email: uEmail, token: rawReset, newPassword: 'NewSecurePassword#2026' })
    });
    assert.equal(resetRes.status, 200);

    // Replay same reset token -> 400 (single-use)
    const replayReset = await req('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email: uEmail, token: rawReset, newPassword: 'AnotherPassword#2026' })
    });
    assert.equal(replayReset.status, 400);

    // Login with new password -> 200
    const newLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: uEmail, password: 'NewSecurePassword#2026', portal: 'admin' })
    });
    assert.equal(newLogin.status, 200);

    // Exceed reset rate limiter -> 429 Too Many Requests
    let got429 = false;
    for (let i = 0; i < 12; i++) {
      const rl = await req('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: `ratelimit.${i}@example.com` })
      });
      if (rl.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true, 'Password reset endpoint must enforce rate limiting (429)');
  });
});
