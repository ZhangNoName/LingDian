import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { config } from 'dotenv';
import { defineConfig, env } from 'prisma/config';
import { targetsPreviewDatabase } from './src/preview-database';

for (const envFile of [
  resolve(process.cwd(), '../../.env'),
  resolve(process.cwd(), '../../backend/.env'),
  resolve(process.cwd(), '.env'),
]) {
  if (existsSync(envFile)) {
    config({ path: envFile, quiet: true });
  }
}

const databaseUrl = env('DATABASE_URL');
const dbCommand = process.argv.indexOf('db');
if (dbCommand !== -1 && process.argv[dbCommand + 1] === 'push') {
  const { values } = parseArgs({
    args: process.argv.slice(dbCommand + 2),
    options: { url: { type: 'string', multiple: true }, help: { type: 'boolean', short: 'h' } },
    strict: false, allowPositionals: true,
  });
  if (!values.help && (values.url ?? [databaseUrl]).some(targetsPreviewDatabase)) {
    throw new Error('db push is disabled for the shared preview database.');
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: databaseUrl,
  },
});
