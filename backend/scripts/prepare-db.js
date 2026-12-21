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

const dbUrl = String(process.env.DATABASE_URL || '').trim();
const isProd = process.env.NODE_ENV === 'production';
const isRender = String(process.env.RENDER || '').toLowerCase() === 'true';
const isCloudProd = isProd || isRender;
const allowSqliteProd = String(process.env.ALLOW_SQLITE_PROD || '').toLowerCase() === 'true';
const isPostgres = dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://');

if (isPostgres) {
  if (isCloudProd && /(localhost|127\.0\.0\.1)/i.test(dbUrl)) {
    console.error('[prepare-db] ERROR: DATABASE_URL points to localhost/127.0.0.1 in a cloud/production environment.');
    console.error('[prepare-db] Set DATABASE_URL in Render Environment Variables to your Render PostgreSQL Internal Database URL.');
    process.exit(1);
  }
  console.log('[prepare-db] PostgreSQL DATABASE_URL detected. Activating schema.postgres.prisma...');
  fs.copyFileSync(
    path.join(prismaDir, 'schema.postgres.prisma'),
    path.join(prismaDir, 'schema.prisma')
  );

  const runEnv = { ...process.env, DATABASE_URL: dbUrl };
  execSync('npx prisma generate', { cwd: backendDir, stdio: 'inherit', env: runEnv });

  // Safe migration strategy: NEVER pass --accept-data-loss or --force-reset
  if (fs.existsSync(migrationsDir) && fs.readdirSync(migrationsDir).length > 0) {
    console.log('[prepare-db] Running version-controlled Prisma migrations (migrate deploy)...');
    execSync('npx prisma migrate deploy', { cwd: backendDir, stdio: 'inherit', env: runEnv });
  } else {
    console.log('[prepare-db] Synchronizing PostgreSQL schema safely (no data-loss flags)...');
    execSync('npx prisma db push', { cwd: backendDir, stdio: 'inherit', env: runEnv });
  }
  console.log('[prepare-db] PostgreSQL Prisma client and schema are synchronized.');
} else if (isCloudProd && !allowSqliteProd) {
  // Never silently create a temporary ephemeral SQLite dev.db during a production/Render build
  console.warn('[prepare-db] WARNING: PostgreSQL DATABASE_URL is not configured in this cloud/production build.');
  console.warn('[prepare-db] Skipping ephemeral SQLite database creation. Generating PostgreSQL Prisma Client only.');
  console.warn('[prepare-db] Configure Render PostgreSQL DATABASE_URL (or set ALLOW_SQLITE_PROD=true with a persistent Render Disk path) before starting.');
  fs.copyFileSync(
    path.join(prismaDir, 'schema.postgres.prisma'),
    path.join(prismaDir, 'schema.prisma')
  );
  execSync('npx prisma generate', {
    cwd: backendDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: 'postgresql://placeholder:placeholder@localhost:5432/placeholder?schema=public'
    }
  });
  console.log('[prepare-db] PostgreSQL Prisma client generated (schema sync deferred until DATABASE_URL is configured).');
} else {
  const effectiveSqliteUrl = dbUrl || 'file:./dev.db';
  if (isCloudProd && allowSqliteProd) {
    console.warn(`[prepare-db] Using SQLite in production (ALLOW_SQLITE_PROD=true, datasource=${effectiveSqliteUrl}). Ensure this path resides on a persistent Render Disk.`);
  } else {
    console.log(`[prepare-db] Using local SQLite datasource (${effectiveSqliteUrl}).`);
    if (!fs.existsSync(envPath) && !dbUrl) {
      fs.writeFileSync(envPath, 'DATABASE_URL="file:./dev.db"\nPORT=4000\n');
    }
  }

  const runEnv = { ...process.env, DATABASE_URL: effectiveSqliteUrl };
  execSync('npx prisma generate', { cwd: backendDir, stdio: 'inherit', env: runEnv });
  console.log('[prepare-db] Synchronizing SQLite schema safely (no data-loss flags)...');
  execSync('npx prisma db push', { cwd: backendDir, stdio: 'inherit', env: runEnv });
  console.log('[prepare-db] SQLite Prisma client and database schema are synchronized.');
}
