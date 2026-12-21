import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { runAdminBootstrap } from '../src/services/adminBootstrapService.js';

const prisma = new PrismaClient();

async function main() {
  try {
    await prisma.$connect();
    const result = await runAdminBootstrap({ env: process.env, prisma, forceEnabled: true });
    if (result.status === 'error') {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('[bootstrap] Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main();
