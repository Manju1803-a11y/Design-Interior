/**
 * Shared normalization & short-window idempotency helpers
 */

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeText(text) {
  return String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

const idempotencyStore = new Map();

/**
 * Prevents simultaneous or duplicate identical requests within ttlMs (default 15s).
 * Returns existing payload if already processed, or marks in-flight.
 */
export function getIdempotentResult(key) {
  if (!key) return null;
  const entry = idempotencyStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    idempotencyStore.delete(key);
    return null;
  }
  return entry;
}

export function setIdempotentResult(key, status, body, ttlMs = 15000) {
  if (!key) return;
  idempotencyStore.set(key, { status, body, expiresAt: Date.now() + ttlMs });
  if (idempotencyStore.size > 500) {
    const now = Date.now();
    for (const [k, v] of idempotencyStore.entries()) {
      if (now > v.expiresAt) idempotencyStore.delete(k);
    }
  }
}
