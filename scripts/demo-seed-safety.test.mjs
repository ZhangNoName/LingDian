import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import test from 'node:test';

import {
  assertDemoSeedAllowed,
  clearPrimaryStoreDemoData,
} from '../backend/scripts/demo-seed-safety.mjs';

test('Prisma rejects a shared preview target from config or a CLI override before connecting', () => {
  const dbPackage = new URL('../packages/db/', import.meta.url);
  const prisma = createRequire(new URL('package.json', dbPackage)).resolve('prisma/build/index.js');
  const preview = 'mysql://fixture@127.0.0.1:1/lingdian_cf_preview';
  const disposable = 'mysql://fixture@127.0.0.1:1/test';
  for (const [databaseUrl, extraArgs] of [[preview, []], [disposable, ['--url', preview]], [disposable, [`--url=${preview}`]]]) {
    const result = spawnSync(process.execPath, [prisma, 'db', 'push', ...extraArgs], {
      cwd: dbPackage, env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /db push is disabled for the shared preview database/);
  }
});

test('demo seed requires an explicit safe environment and opt-in', () => {
  for (const nodeEnv of [undefined, '', 'prod', 'Production', 'production']) {
    assert.throws(
      () => assertDemoSeedAllowed({ NODE_ENV: nodeEnv, ALLOW_DEMO_SEED: 'true' }),
      /NODE_ENV=development or NODE_ENV=test/,
    );
  }

  assert.throws(
    () => assertDemoSeedAllowed({ NODE_ENV: 'development' }),
    /ALLOW_DEMO_SEED=true/,
  );
  assert.doesNotThrow(() => assertDemoSeedAllowed({
    NODE_ENV: 'development',
    ALLOW_DEMO_SEED: 'true',
    DATABASE_URL: 'mysql://localhost/lingdian_test',
  }));
  assert.doesNotThrow(() => assertDemoSeedAllowed({
    NODE_ENV: 'test',
    ALLOW_DEMO_SEED: 'true',
    DATABASE_URL: 'mysql://localhost/lingdian_test',
  }));
  for (const url of ['mysql://localhost:43306/other', 'mysql://db/lingdian%5Fcf_preview']) {
    assert.throws(() => assertDemoSeedAllowed({
      NODE_ENV: 'development', ALLOW_DEMO_SEED: 'true', DATABASE_URL: url,
    }), /shared preview/);
  }
});

test('demo reset clears restricted payment rows first and scopes every delete to the primary store', async () => {
  const calls = [];
  const modelNames = [
    'paymentTransaction',
    'paymentWebhookEvent',
    'paymentIntent',
    'integrationOutbox',
    'inventoryReservation',
    'inventoryRecipe',
    'inventoryMovement',
    'inventoryAlert',
    'inventoryItem',
    'orderStatusLog',
    'orderItemSelection',
    'orderItem',
    'order',
    'productSelectionGroup',
    'selectionOption',
    'selectionGroup',
    'productSKU',
    'product',
    'category',
  ];
  const tx = Object.fromEntries(modelNames.map((model) => [model, {
    deleteMany: async (args) => calls.push({ model, args }),
  }]));

  await clearPrimaryStoreDemoData(tx, 'primary-store');

  assert.deepEqual(calls.map(({ model }) => model), modelNames);
  for (const { args } of calls) {
    assert.match(JSON.stringify(args), /primary-store/);
  }
  assert.deepEqual(calls[0].args, {
    where: { paymentIntent: { order: { storeId: 'primary-store' } } },
  });
  assert.deepEqual(calls[2].args, {
    where: { order: { storeId: 'primary-store' } },
  });
  assert.deepEqual(calls.find((call) => call.model === 'order').args, {
    where: { storeId: 'primary-store' },
  });
});
