import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { createMariaDbConnectionConfig, isLocalPreviewConnection, PREVIEW_DATABASE_NAME, PrismaClient } from '@lingdian/db';
import { bootstrapAccounts, bootstrapFirstAdministrator, seedLocalMerchant } from './auth-bootstrap.lib.mjs';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) throw new Error('DATABASE_URL is required.');

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb(createMariaDbConnectionConfig(databaseUrl, {
    requireTls: process.env.DATABASE_MODE === 'external' ||
      (process.env.NODE_ENV === 'production' && process.env.DATABASE_MODE !== 'local'),
  })),
});

async function main() {
  const options = { prisma, env: process.env };
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--first-administrator') {
    if (isLocalPreviewConnection(databaseUrl)) {
      const [row] = await prisma.$queryRaw`SELECT DATABASE() AS name`;
      if (row?.name !== PREVIEW_DATABASE_NAME) throw new Error('Unexpected preview database.');
    }
    await bootstrapFirstAdministrator(options);
    console.log('First platform administrator created. A password change is required at sign-in.');
  } else if (args.length === 1 && args[0] === '--local-merchant') {
    const outcome = await seedLocalMerchant(options);
    if (outcome === 'occupied') throw new Error('The default merchant username is already in use by another account.');
    console.log(`Default merchant ${outcome}.`);
  } else if (!args.length) {
    const result = await bootstrapAccounts(options);
    console.log(`Bootstrap accounts ready: super administrator ${bootstrapAction(result.admin)}, merchant ${bootstrapAction(result.merchant)}.`);
  } else {
    throw new Error('Unknown account initialization mode.');
  }
}

main()
  .catch((error) => {
    console.error(safeErrorMessage(error));
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());

function bootstrapAction(result) {
  if (result.created) return 'created';
  return result.changed ? 'synchronized' : 'unchanged';
}

function safeErrorMessage(error) {
  if (process.argv.includes('--first-administrator') && error?.code) {
    return 'First administrator initialization failed. Check database connectivity and account availability.';
  }
  const message = error instanceof Error ? error.message : 'Bootstrap account initialization failed.';
  return [databaseUrl]
    .reduce((sanitized, secret) => sanitized.split(secret).join('[DATABASE_URL]'), message);
}
