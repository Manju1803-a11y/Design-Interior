import crypto from 'crypto';
import { validateMetaEncryptionKey } from '../config/env.js';

export function isMetaEncryptionReady(env = process.env) {
  return validateMetaEncryptionKey(env).valid;
}

function getEncryptionKey(env = process.env) {
  const check = validateMetaEncryptionKey(env, { required: env.NODE_ENV === 'production' });
  if (!check.valid || !check.key) {
    throw new Error(
      check.error ||
        '[security] META_ENCRYPTION_KEY (minimum 16 characters) is required in production.'
    );
  }
  return crypto.createHash('sha256').update(String(check.key)).digest();
}

export function encryptSecret(plaintext) {
  if (!plaintext) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload) {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const [, ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final()
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function signOAuthState(payload = {}) {
  const data = {
    ...payload,
    nonce: crypto.randomBytes(12).toString('hex'),
    iat: Date.now()
  };
  const encoded = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getEncryptionKey())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(stateToken, maxAgeMs = 15 * 60 * 1000) {
  if (!stateToken || typeof stateToken !== 'string' || !stateToken.includes('.')) {
    return { valid: false, error: 'Invalid OAuth state format' };
  }
  const [encoded, sig] = stateToken.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getEncryptionKey())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, error: 'OAuth state signature mismatch (possible CSRF)' };
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.iat || Date.now() - payload.iat > maxAgeMs) {
      return { valid: false, error: 'OAuth state expired. Please restart connection.' };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, error: 'Corrupted OAuth state payload' };
  }
}

export function verifyMetaWebhookSignature(rawBody, signatureHeader, appSecret = process.env.META_APP_SECRET) {
  if (!appSecret) {
    return { valid: false, reason: 'META_APP_SECRET is not configured on the server' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string' || !signatureHeader.startsWith('sha256=')) {
    return { valid: false, reason: 'Missing or malformed X-Hub-Signature-256 header' };
  }
  if (!rawBody || (!Buffer.isBuffer(rawBody) && typeof rawBody !== 'string')) {
    return { valid: false, reason: 'Missing raw request body for signature verification' };
  }
  const expected = `sha256=${crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex')}`;
  const actualBuf = Buffer.from(signatureHeader, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { valid: false, reason: 'Webhook HMAC signature verification failed' };
  }
  return { valid: true };
}

export function sanitizeIntegration(integration) {
  if (!integration) return null;
  const { encryptedAccessToken, pages, ...rest } = integration;
  return {
    ...rest,
    hasToken: Boolean(encryptedAccessToken),
    pages: Array.isArray(pages)
      ? pages.map(({ encryptedPageToken, ...pageRest }) => ({
          ...pageRest,
          hasPageToken: Boolean(encryptedPageToken)
        }))
      : undefined
  };
}
