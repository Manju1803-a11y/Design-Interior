import crypto from 'crypto';
import path from 'path';

const rateBuckets = new Map();

/**
 * Sliding-window in-memory rate limiter for auth, reset, public forms, and sensitive endpoints.
 */
export function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, keyPrefix = 'global', message = 'Too many requests. Please try again later.', keyGenerator = null } = {}) {
  return (req, res, next) => {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
    const keyPart = typeof keyGenerator === 'function' ? keyGenerator(req) : ip;
    const key = `${keyPrefix}:${keyPart}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) || [];
    const recent = bucket.filter((ts) => now - ts < windowMs);
    if (recent.length >= max) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ message });
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    // Bound map memory periodically
    if (rateBuckets.size > 5000) {
      const oldestKey = rateBuckets.keys().next().value;
      rateBuckets.delete(oldestKey);
    }
    next();
  };
}

export function clearRateLimitsForTest() {
  rateBuckets.clear();
}

const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.xlsx', '.csv', '.txt', '.dwg', '.dxf'
]);

const BLOCKED_EXTENSIONS = new Set([
  '.html', '.htm', '.svg', '.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx',
  '.exe', '.bat', '.cmd', '.ps1', '.sh', '.php', '.py', '.rb', '.jar', '.msi', '.dll'
]);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function hasMagicBytes(buf, ext) {
  if (!buf || buf.length < 2) return false;
  if (ext === '.pdf') return buf.slice(0, 4).toString('ascii') === '%PDF';
  if (ext === '.png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === '.jpg' || ext === '.jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === '.webp') return buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  if (ext === '.xlsx') return buf[0] === 0x50 && buf[1] === 0x4b; // PK zip
  if (ext === '.csv' || ext === '.txt') {
    const sample = buf.slice(0, 2048).toString('utf8').toLowerCase();
    // Reject HTML/script smuggling inside text/csv uploads
    if (/<script[\s>]|<html[\s>]|<svg[\s>]|javascript:/i.test(sample)) return false;
    return true;
  }
  if (ext === '.dxf') return /\bSECTION\b/i.test(buf.slice(0, 4096).toString('ascii'));
  if (ext === '.dwg') return /^AC(?:10|15|18|21|24|27|32|33)[0-9]{2}$/.test(buf.slice(0, 6).toString('ascii'));
  return false;
}

/**
 * Validates uploaded document extension, size, magic-bytes signature, and generates a safe server filename.
 */
export function validateUploadPayload({ fileName, base64Data, mimeType = '', maxBytes = MAX_UPLOAD_BYTES }) {
  const safeOriginal = path.basename(String(fileName || ''));
  if (!safeOriginal || safeOriginal.includes('..') || safeOriginal.includes('\0')) {
    return { valid: false, message: 'Invalid filename' };
  }
  const ext = path.extname(safeOriginal).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return { valid: false, message: `Security policy blocks uploading ${ext} files.` };
  }
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { valid: false, message: `Unsupported file type "${ext}". Allowed: PDF, PNG, JPG, WEBP, XLSX, CSV, TXT, DWG, DXF.` };
  }
  const lowerMime = String(mimeType || '').toLowerCase();
  if (lowerMime.includes('html') || lowerMime.includes('svg') || lowerMime.includes('javascript')) {
    return { valid: false, message: 'Unsafe MIME type rejected.' };
  }
  const rawB64 = String(base64Data || '').includes(',') ? String(base64Data).split(',')[1] : String(base64Data || '');
  if (!rawB64) return { valid: false, message: 'Empty file upload payload.' };

  const buffer = Buffer.from(rawB64, 'base64');
  if (!buffer.length || buffer.length > maxBytes) {
    return { valid: false, message: `File size must be between 1 byte and ${maxBytes / (1024 * 1024)} MB.` };
  }
  if (!hasMagicBytes(buffer, ext)) {
    return { valid: false, message: `File contents do not match ${ext} signature or contain unsafe markup.` };
  }

  const storedFileName = `${crypto.randomUUID()}${ext}`;
  const contentTypeMap = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.csv': 'text/csv; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.dwg': 'application/acad',
    '.dxf': 'application/dxf'
  };

  return {
    valid: true,
    ext,
    buffer,
    sizeBytes: buffer.length,
    mimeType: contentTypeMap[ext] || 'application/octet-stream',
    storedFileName,
    originalName: safeOriginal.replace(/[^a-zA-Z0-9._-]/g, '_')
  };
}

export function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function verifyRazorpayPaymentSignature({ orderId, paymentId, signature, secret }) {
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const sigBuf = Buffer.from(String(signature), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function verifyRazorpayWebhookSignature(rawBody, signatureHeader, webhookSecret) {
  if (!webhookSecret || !signatureHeader || !rawBody) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(String(signatureHeader), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
