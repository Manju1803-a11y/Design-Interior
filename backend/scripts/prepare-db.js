import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.join(__dirname, '..');
const prismaDir = path.join(backendDir, 'prisma');
const migrationsDir = path.join(prismaDir, 'migrations');
const envPath = path.join(backendDir, '.env');

const dbUrl = process.env.DATABASE_URL || '';
const isProd = process.env.NODE_ENV === 'production';

if (dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://')) {
  if ((process.env.RENDER || isProd) && /(localhost|127\.0\.0\.1)/i.test(dbUrl)) {
    console.error('[prepare-db] ERROR: DATABASE_URL points to localhost/127.0.0.1 in a cloud/production environment.');
    console.error('[prepare-db] Set DATABASE_URL in Render Environment Variables to your Render PostgreSQL Internal Database URL.');
    process.exit(1);
  }
  console.log('[prepare-db] PostgreSQL DATABASE_URL detected. Activating schema.postgres.prisma...');
  fs.copyFileSync(
    path.join(prismaDir, 'schema.postgres.prisma'),
    path.join(prismaDir, 'schema.prisma')
  );
} else {
  if (isProd && process.env.ALLOW_SQLITE_PROD !== 'true') {
    console.warn('[prepare-db] WARNING: Non-PostgreSQL DATABASE_URL detected in production. Configure managed PostgreSQL for persistent storage.');
  } else {
    console.log('[prepare-db] Using SQLite datasource (file:./dev.db).');
  }
  if (!fs.existsSync(envPath) && !process.env.DATABASE_URL) {
    fs.writeFileSync(envPath, 'DATABASE_URL="file:./dev.db"\nPORT=4000\n');
  }
}

const runEnv = {
  ...process.env,
  DATABASE_URL: dbUrl || 'file:./dev.db'
};

execSync('npx prisma generate', { cwd: backendDir, stdio: 'inherit', env: runEnv });

// Safe migration strategy: NEVER pass --accept-data-loss in production or development
if (isProd && fs.existsSync(migrationsDir)) {
  console.log('[prepare-db] Running version-controlled Prisma migrations (migrate deploy)...');
  execSync('npx prisma migrate deploy', { cwd: backendDir, stdio: 'inherit', env: runEnv });
} else {
  console.log('[prepare-db] Synchronizing schema safely (no data-loss flags)...');
  execSync('npx prisma db push', { cwd: backendDir, stdio: 'inherit', env: runEnv });
}
console.log('[prepare-db] Prisma client and database schema are synchronized.');
