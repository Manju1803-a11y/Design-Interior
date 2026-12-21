import 'dotenv/config';

export const MIN_JWT_SECRET_LENGTH = 24;
export const MIN_META_ENCRYPTION_KEY_LENGTH = 16;

/**
 * Strictly parse boolean environment flags.
 * - "true", "1", "yes" (case-insensitive) => true
 * - "false", "0", "no", "", undefined, null => false
 * Never treats the string "false" as truthy.
 */
export function parseBooleanEnv(value, defaultValue = false) {
  if (value === undefined || value === null) return defaultValue;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized) return defaultValue;
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return defaultValue;
}

export function parsePositiveIntEnv(value, defaultValue) {
  if (value === undefined || value === null || String(value).trim() === '') return defaultValue;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : defaultValue;
}

export function parseOriginsList(...rawValues) {
  const origins = [];
  for (const raw of rawValues) {
    if (!raw) continue;
    for (const part of String(raw).split(',')) {
      const trimmed = part.trim().replace(/\/+$/, '');
      if (trimmed && !origins.includes(trimmed)) {
        origins.push(trimmed);
      }
    }
  }
  return origins;
}

export function isEmailDeliveryConfigured(env = process.env) {
  return Boolean(
    (String(env.SMTP_HOST || '').trim() && String(env.SMTP_USER || '').trim() && String(env.SMTP_PASS || '').trim()) ||
    String(env.RESEND_API_KEY || '').trim() ||
    String(env.SENDGRID_API_KEY || '').trim()
  );
}

export function isMetaIntegrationEnabled(env = process.env) {
  return Boolean(
    String(env.META_APP_ID || '').trim() &&
    String(env.META_APP_SECRET || '').trim() &&
    String(env.META_REDIRECT_URI || '').trim()
  );
}

export function resolveJwtSecret(env = process.env) {
  const isProd = env.NODE_ENV === 'production';
  const configured = String(env.JWT_SECRET || '').trim();

  if (configured.length >= MIN_JWT_SECRET_LENGTH) {
    return configured;
  }

  if (isProd) {
    throw new Error(
      `[FATAL] Missing or invalid JWT_SECRET. Configure JWT_SECRET (minimum ${MIN_JWT_SECRET_LENGTH} characters) in Render Dashboard -> Environment Variables before starting in production.`
    );
  }

  if (configured.length > 0 && configured.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `[FATAL] Invalid JWT_SECRET: must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`
    );
  }

  // Non-production local development convenience only (never used when NODE_ENV=production)
  return 'dezine-street-development-jwt-secret-2026';
}

export function validateMetaEncryptionKey(env = process.env, { required = false } = {}) {
  const isProd = env.NODE_ENV === 'production';
  const configured = String(env.META_ENCRYPTION_KEY || '').trim();
  const metaEnabled = required || isMetaIntegrationEnabled(env);

  if (configured.length >= MIN_META_ENCRYPTION_KEY_LENGTH) {
    return { valid: true, configured: true, key: configured };
  }

  if (configured.length > 0 && configured.length < MIN_META_ENCRYPTION_KEY_LENGTH) {
    return {
      valid: false,
      configured: true,
      error: `[security] META_ENCRYPTION_KEY must be at least ${MIN_META_ENCRYPTION_KEY_LENGTH} characters long.`
    };
  }

  if (isProd && metaEnabled) {
    return {
      valid: false,
      configured: false,
      error: `[security] META_ENCRYPTION_KEY (minimum ${MIN_META_ENCRYPTION_KEY_LENGTH} characters) is required in Render Environment Variables when Meta integration is enabled.`
    };
  }

  if (isProd) {
    return {
      valid: false,
      configured: false,
      optional: true,
      error: `[security] META_ENCRYPTION_KEY (minimum ${MIN_META_ENCRYPTION_KEY_LENGTH} characters) is not configured. Configure it in Render Environment Variables to enable Meta credential encryption.`
    };
  }

  return {
    valid: true,
    configured: false,
    key: String(env.JWT_SECRET || '').trim() || 'dezine-street-dev-meta-encryption-key'
  };
}

export function resolveAiProviderConfig(env = process.env) {
  const openaiApiKey = String(env.OPENAI_API_KEY || '').trim();
  const geminiApiKey = String(env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '').trim();
  const openaiConfigured = Boolean(openaiApiKey);
  const geminiConfigured = Boolean(geminiApiKey);
  const requested = String(env.AI_PROVIDER || 'auto').trim().toLowerCase();

  let activeChatProvider = 'local';
  if (requested === 'openai' && openaiConfigured) {
    activeChatProvider = 'openai';
  } else if (requested === 'gemini' && geminiConfigured) {
    activeChatProvider = 'gemini';
  } else if (requested === 'local') {
    activeChatProvider = 'local';
  } else if (openaiConfigured) {
    activeChatProvider = 'openai';
  } else if (geminiConfigured) {
    activeChatProvider = 'gemini';
  }

  return {
    requestedProvider: requested,
    openaiConfigured,
    geminiConfigured,
    openaiApiKey,
    geminiApiKey,
    openaiModel: String(env.OPENAI_MODEL || '').trim() || 'gpt-4o-mini',
    geminiModel: String(env.GEMINI_MODEL || '').trim() || 'gemini-4-hydrogen',
    geminiVisionModel: String(env.GEMINI_VISION_MODEL || env.GEMINI_MODEL || '').trim() || 'gemini-4-hydrogen',
    geminiEmbeddingModel: String(env.GEMINI_EMBEDDING_MODEL || '').trim() || 'gemini-embedding-001',
    geminiTimeoutMs: parsePositiveIntEnv(env.GEMINI_TIMEOUT_MS, 30000),
    openaiTimeoutMs: parsePositiveIntEnv(env.OPENAI_TIMEOUT_MS, 30000),
    activeChatProvider,
    anyExternalProviderConfigured: openaiConfigured || geminiConfigured
  };
}

export function validateEnvironment(env = process.env) {
  const nodeEnv = String(env.NODE_ENV || 'development').trim();
  const isProd = nodeEnv === 'production';
  const port = parsePositiveIntEnv(env.PORT, 4000);
  const host = String(env.HOST || '0.0.0.0').trim() || '0.0.0.0';
  const databaseUrl = String(env.DATABASE_URL || '').trim() || 'file:./dev.db';
  const databaseProvider =
    databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://')
      ? 'postgresql'
      : 'sqlite';

  const errors = [];
  const warnings = [];

  let jwtSecret = '';
  try {
    jwtSecret = resolveJwtSecret(env);
  } catch (err) {
    errors.push(err.message);
  }

  const metaEnabled = isMetaIntegrationEnabled(env);
  const metaEncryption = validateMetaEncryptionKey(env, { required: metaEnabled });
  if (metaEnabled && !metaEncryption.valid) {
    errors.push(metaEncryption.error);
  } else if (metaEncryption.configured && !metaEncryption.valid) {
    errors.push(metaEncryption.error);
  }

  const allowSqliteProd = parseBooleanEnv(env.ALLOW_SQLITE_PROD, false);
  const isRender = parseBooleanEnv(env.RENDER, false);

  if (isProd && databaseProvider === 'sqlite' && !allowSqliteProd) {
    const dbMsg =
      '[env] DATABASE_URL must be set to a Render PostgreSQL URL in production (or explicitly set ALLOW_SQLITE_PROD=true with a persistent Render Disk path).';
    if (isRender) {
      errors.push(`[FATAL] ${dbMsg}`);
    } else {
      warnings.push(dbMsg);
    }
  }

  if (isProd && databaseProvider === 'postgresql' && /(localhost|127\.0\.0\.1)/i.test(databaseUrl)) {
    errors.push(
      '[FATAL] DATABASE_URL points to localhost/127.0.0.1 in production. Use your managed Render PostgreSQL Internal Database URL.'
    );
  }

  const enableDemoSeed = parseBooleanEnv(env.ENABLE_DEMO_SEED, false);
  const allowedOrigins = parseOriginsList(
    env.CLIENT_ORIGIN,
    env.CORS_ORIGIN,
    env.RENDER_EXTERNAL_URL
  );
  const ai = resolveAiProviderConfig(env);

  if (isProd && !ai.anyExternalProviderConfigured) {
    warnings.push(
      '[env] Neither OPENAI_API_KEY nor GEMINI_API_KEY is configured. External AI generation is disabled; local ERP assistant remains available.'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    nodeEnv,
    isProd,
    host,
    port,
    databaseUrl,
    databaseProvider,
    jwtSecret,
    jwtConfigured: Boolean(String(env.JWT_SECRET || '').trim().length >= MIN_JWT_SECRET_LENGTH),
    enableDemoSeed,
    enableAdminBootstrap: parseBooleanEnv(env.ENABLE_ADMIN_BOOTSTRAP, false),
    emailDeliveryConfigured: isEmailDeliveryConfigured(env),
    allowedOrigins,
    meta: {
      enabled: metaEnabled,
      encryptionConfigured: metaEncryption.configured && metaEncryption.valid,
      graphVersion: String(env.META_GRAPH_API_VERSION || 'v22.0').trim(),
      webhookVerifyTokenConfigured: Boolean(String(env.META_WEBHOOK_VERIFY_TOKEN || '').trim())
    },
    ai
  };
}

/**
 * Returns a safe, non-sensitive summary suitable for /api/health and startup logs.
 * NEVER includes secret values, API keys, tokens, or database credentials.
 */
export function getPublicEnvSummary(env = process.env) {
  const cfg = validateEnvironment(env);
  return {
    nodeEnv: cfg.nodeEnv,
    databaseProvider: cfg.databaseProvider,
    jwtConfigured: cfg.jwtConfigured,
    metaIntegrationEnabled: cfg.meta.enabled,
    metaEncryptionConfigured: cfg.meta.encryptionConfigured,
    demoSeedEnabled: cfg.enableDemoSeed,
    adminBootstrapEnabled: cfg.enableAdminBootstrap,
    emailDeliveryConfigured: cfg.emailDeliveryConfigured,
    corsOriginsConfigured: cfg.allowedOrigins.length > 0,
    ai: {
      openaiConfigured: cfg.ai.openaiConfigured,
      geminiConfigured: cfg.ai.geminiConfigured,
      activeChatProvider: cfg.ai.activeChatProvider,
      externalAiAvailable: cfg.ai.anyExternalProviderConfigured
    }
  };
}

export function assertValidEnvironment(env = process.env) {
  const cfg = validateEnvironment(env);
  for (const warning of cfg.warnings) {
    console.warn(warning);
  }
  if (!cfg.valid) {
    const message = cfg.errors.join('\n');
    throw new Error(message);
  }
  return cfg;
}
