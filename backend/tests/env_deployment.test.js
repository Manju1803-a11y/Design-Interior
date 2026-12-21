import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import {
  parseBooleanEnv,
  resolveJwtSecret,
  validateMetaEncryptionKey,
  resolveAiProviderConfig,
  validateEnvironment,
  getPublicEnvSummary
} from '../src/config/env.js';
import { encryptSecret, decryptSecret } from '../src/utils/metaCrypto.js';
import { callOpenAiAgent, AiServiceError } from '../src/services/aiAgentService.js';
import { seedIfEmpty } from '../prisma/seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.join(__dirname, '..');

const VALID_JWT_SECRET = 'render_prod_test_jwt_secret_key_2026_secure_32chars';
const VALID_META_KEY = 'render_prod_meta_aes256_gcm_secret_key_2026';

test('ENV-01: Missing JWT_SECRET in production throws clear Render error without leaking secrets', () => {
  assert.throws(
    () => resolveJwtSecret({ NODE_ENV: 'production' }),
    (err) => {
      assert.match(err.message, /\[FATAL\]/);
      assert.match(err.message, /JWT_SECRET/);
      assert.match(err.message, /Render/i);
      return true;
    }
  );
});

test('ENV-02: JWT_SECRET below 24 characters fails validation in both production and development', () => {
  assert.throws(() => resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'too_short_secret' }), /24 characters/);
  assert.throws(() => resolveJwtSecret({ NODE_ENV: 'development', JWT_SECRET: 'short_key_123' }), /24 characters/);
});

test('ENV-03: Valid JWT_SECRET (24+ chars) passes validation', () => {
  const secret = resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: VALID_JWT_SECRET });
  assert.equal(secret, VALID_JWT_SECRET);
});

test('ENV-04: Missing optional META_ENCRYPTION_KEY when Meta is disabled allows startup', () => {
  const cfg = validateEnvironment({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET
  });
  assert.equal(cfg.valid, true);
  assert.equal(cfg.meta.enabled, false);
  assert.equal(cfg.meta.encryptionConfigured, false);
});

test('ENV-05: Missing META_ENCRYPTION_KEY when Meta integration is enabled fails validation', () => {
  const cfg = validateEnvironment({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET,
    META_APP_ID: '123456',
    META_APP_SECRET: 'secret_abc',
    META_REDIRECT_URI: 'https://example.onrender.com/api/meta/oauth/callback'
  });
  assert.equal(cfg.valid, false);
  assert.ok(cfg.errors.some((e) => /META_ENCRYPTION_KEY/.test(e)));
});

test('ENV-06: Invalid META_ENCRYPTION_KEY length (< 16 chars) fails validation', () => {
  const check = validateMetaEncryptionKey({
    NODE_ENV: 'production',
    META_ENCRYPTION_KEY: 'too-short'
  });
  assert.equal(check.valid, false);
  assert.match(check.error, /16 characters/);
});

test('ENV-07: ENABLE_DEMO_SEED boolean parsing handles false, unset, and true safely', () => {
  assert.equal(parseBooleanEnv(undefined, false), false);
  assert.equal(parseBooleanEnv('', false), false);
  assert.equal(parseBooleanEnv('false', false), false);
  assert.equal(parseBooleanEnv('FALSE', false), false);
  assert.equal(parseBooleanEnv('0', false), false);
  assert.equal(parseBooleanEnv('true', false), true);
  assert.equal(parseBooleanEnv('TRUE', false), true);

  const disabledCfg = validateEnvironment({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET,
    ENABLE_DEMO_SEED: 'false'
  });
  assert.equal(disabledCfg.enableDemoSeed, false);

  const unsetCfg = validateEnvironment({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET
  });
  assert.equal(unsetCfg.enableDemoSeed, false);

  const enabledCfg = validateEnvironment({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET,
    ENABLE_DEMO_SEED: 'true'
  });
  assert.equal(enabledCfg.enableDemoSeed, true);
});

test('ENV-08: AI provider selection covers none, OpenAI only, Gemini only, and both configured', () => {
  const none = resolveAiProviderConfig({});
  assert.equal(none.openaiConfigured, false);
  assert.equal(none.geminiConfigured, false);
  assert.equal(none.activeChatProvider, 'local');
  assert.equal(none.anyExternalProviderConfigured, false);

  const openaiOnly = resolveAiProviderConfig({ OPENAI_API_KEY: 'sk-test-key' });
  assert.equal(openaiOnly.openaiConfigured, true);
  assert.equal(openaiOnly.geminiConfigured, false);
  assert.equal(openaiOnly.activeChatProvider, 'openai');

  const geminiOnly = resolveAiProviderConfig({ GEMINI_API_KEY: 'AIza-test-key' });
  assert.equal(geminiOnly.openaiConfigured, false);
  assert.equal(geminiOnly.geminiConfigured, true);
  assert.equal(geminiOnly.activeChatProvider, 'gemini');

  const bothDefault = resolveAiProviderConfig({
    OPENAI_API_KEY: 'sk-test-key',
    GEMINI_API_KEY: 'AIza-test-key'
  });
  assert.equal(bothDefault.activeChatProvider, 'openai');

  const bothExplicitGemini = resolveAiProviderConfig({
    OPENAI_API_KEY: 'sk-test-key',
    GEMINI_API_KEY: 'AIza-test-key',
    AI_PROVIDER: 'gemini'
  });
  assert.equal(bothExplicitGemini.activeChatProvider, 'gemini');
});

test('ENV-09: getPublicEnvSummary never exposes secrets or credentials', () => {
  const summary = getPublicEnvSummary({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET,
    META_ENCRYPTION_KEY: VALID_META_KEY,
    OPENAI_API_KEY: 'sk-super-secret-openai-key',
    GEMINI_API_KEY: 'AIza-super-secret-gemini-key',
    DATABASE_URL: 'postgresql://user:supersecretpass@host:5432/db'
  });
  const serialized = JSON.stringify(summary);
  assert.ok(!serialized.includes(VALID_JWT_SECRET));
  assert.ok(!serialized.includes(VALID_META_KEY));
  assert.ok(!serialized.includes('sk-super-secret'));
  assert.ok(!serialized.includes('AIza-super-secret'));
  assert.ok(!serialized.includes('supersecretpass'));
  assert.equal(summary.jwtConfigured, true);
  assert.equal(summary.metaEncryptionConfigured, true);
  assert.equal(summary.ai.openaiConfigured, true);
  assert.equal(summary.ai.geminiConfigured, true);
});

test('META-01: AES-256-GCM encryption and decryption round-trip preserves token and rejects tampering', () => {
  const prevKey = process.env.META_ENCRYPTION_KEY;
  process.env.META_ENCRYPTION_KEY = VALID_META_KEY;
  try {
    const rawToken = 'EAAGm0PX4ZCpsBA_sample_meta_page_access_token_2026';
    const ciphertext = encryptSecret(rawToken);
    assert.ok(ciphertext.startsWith('v1:'));
    assert.ok(!ciphertext.includes(rawToken));
    assert.equal(decryptSecret(ciphertext), rawToken);

    // Tampered ciphertext must return null
    const tampered = ciphertext.slice(0, -4) + 'ffff';
    assert.equal(decryptSecret(tampered), null);
  } finally {
    if (prevKey === undefined) delete process.env.META_ENCRYPTION_KEY;
    else process.env.META_ENCRYPTION_KEY = prevKey;
  }
});

test('DB-01: Render production rejects missing PostgreSQL URL unless ALLOW_SQLITE_PROD=true, and rejects localhost Postgres', () => {
  const missingPgOnRender = validateEnvironment({
    NODE_ENV: 'production',
    RENDER: 'true',
    JWT_SECRET: VALID_JWT_SECRET
  });
  assert.equal(missingPgOnRender.valid, false);
  assert.ok(missingPgOnRender.errors.some((e) => /DATABASE_URL/.test(e)));

  const localhostPg = validateEnvironment({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET,
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db'
  });
  assert.equal(localhostPg.valid, false);
  assert.ok(localhostPg.errors.some((e) => /localhost/.test(e)));

  const managedPg = validateEnvironment({
    NODE_ENV: 'production',
    RENDER: 'true',
    JWT_SECRET: VALID_JWT_SECRET,
    DATABASE_URL: 'postgresql://dezinestreet_user:pass@dpg-abc123-a/dezinestreet_erp'
  });
  assert.equal(managedPg.valid, true);
  assert.equal(managedPg.databaseProvider, 'postgresql');
});

test('AI-01: OpenAI upstream failure returns controlled AiServiceError without crashing', async () => {
  const prevKey = process.env.OPENAI_API_KEY;
  const origFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = 'sk-test-failure-key';
  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
  try {
    await assert.rejects(
      () =>
        callOpenAiAgent({
          systemPrompt: 'test',
          historyMessages: [],
          userMessage: 'hello',
          projectContext: null,
          permissions: {},
          prisma: null
        }),
      (err) => {
        assert.ok(err instanceof AiServiceError);
        assert.equal(err.status, 502);
        return true;
      }
    );
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevKey;
  }
});

test('SEED-01: Demo seeding is idempotent and does not duplicate or wipe existing users', async () => {
  const first = await seedIfEmpty();
  const second = await seedIfEmpty();
  assert.equal(second.seeded, false);
  assert.equal(second.status, 'skipped');
  assert.equal(second.reason, 'existing_data');
  assert.ok(first.status === 'completed' || first.status === 'skipped');
});

test('DEPLOY-01: Production server fails fast with clear error when JWT_SECRET is missing', async () => {
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: '4198',
      JWT_SECRET: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  const exitCode = await new Promise((resolve) => {
    child.on('exit', (code) => resolve(code));
  });

  assert.notEqual(exitCode, 0);
  assert.match(stderr, /JWT_SECRET/);
});

test('DEPLOY-02: Production server boots cleanly, passes /api/health, CORS, auth, and expired-token checks', async () => {
  const port = 4199;
  const baseUrl = `http://127.0.0.1:${port}`;
  const allowedOrigin = 'https://dezinestreetstudiollp.onrender.com';

  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      JWT_SECRET: VALID_JWT_SECRET,
      ENABLE_DEMO_SEED: 'false',
      ALLOW_SQLITE_PROD: 'true',
      CLIENT_ORIGIN: allowedOrigin,
      OPENAI_API_KEY: '',
      GEMINI_API_KEY: '',
      META_ENCRYPTION_KEY: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => { stdout += d.toString(); });
  child.stderr.on('data', (d) => { stderr += d.toString(); });

  // Wait for /api/health to respond (up to 20s to tolerate cold ESM + Prisma startup under load)
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  try {
    assert.equal(ready, true, `Production server failed to start.\nSTDOUT: ${stdout}\nSTDERR: ${stderr}`);

    // 1. /api/health & /health
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.database.connected, true);
    assert.equal(health.environment.jwtConfigured, true);
    assert.equal(health.environment.demoSeedEnabled, false);
    assert.equal(health.ai.externalAiAvailable, false);
    assert.ok(!JSON.stringify(health).includes(VALID_JWT_SECRET));

    // 2. CORS check (allowed vs disallowed)
    const allowedCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: allowedOrigin }
    });
    assert.equal(allowedCors.headers.get('access-control-allow-origin'), allowedOrigin);

    const blockedCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-unauthorized-domain.example' }
    });
    assert.equal(blockedCors.headers.get('access-control-allow-origin'), null);

    // 3. Protected endpoint without token -> 401
    const unauthRes = await fetch(`${baseUrl}/api/projects`);
    assert.equal(unauthRes.status, 401);

    // 4. Registration + Login + Invalid password + Expired token
    const uniqueEmail = `deploy_qa_${Date.now()}@example.com`;
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Deploy QA User',
        email: uniqueEmail,
        password: 'StrongPassword123!'
      })
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.ok(regData.token);

    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: uniqueEmail, password: 'WrongPassword!' })
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: uniqueEmail, password: 'StrongPassword123!' })
    });
    assert.equal(goodLogin.status, 200);
    const loginData = await goodLogin.json();
    assert.ok(loginData.token);

    // Valid token accesses protected route
    const authedRes = await fetch(`${baseUrl}/api/projects`, {
      headers: { Authorization: `Bearer ${loginData.token}` }
    });
    assert.equal(authedRes.status, 200);

    // Expired token rejected with 401
    const expiredToken = jwt.sign(
      { sub: loginData.user.id, role: loginData.user.role, companyId: 'default', tv: 1 },
      VALID_JWT_SECRET,
      { expiresIn: -10 }
    );
    const expiredRes = await fetch(`${baseUrl}/api/projects`, {
      headers: { Authorization: `Bearer ${expiredToken}` }
    });
    assert.equal(expiredRes.status, 401);
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
  }
});
