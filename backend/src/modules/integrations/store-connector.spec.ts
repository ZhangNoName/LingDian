import { strict as assert } from 'node:assert';
import { createHmac, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { IntegrationCatalogService } from './integration-catalog.service';
import * as transport from './store-connector';

test('merchant connector destinations require public HTTPS and credentials stay out of URLs', () => {
  for (const input of ['http://connector.example/events', 'https://user:pass@connector.example/', 'https://connector.example/?token=test']) {
    assert.throws(() => transport.connectorUrl(input));
  }
  for (const ip of ['127.0.0.1', '169.254.169.254', '172.16.1.1', '::1', '::ffff:10.0.0.1', '2002:7f00::1']) {
    assert.equal(transport.publicConnectorAddress(ip), false);
  }
  assert.ok(transport.publicConnectorAddress('1.1.1.1'));
  assert.ok(transport.publicConnectorAddress('2606:4700:4700::1111'));
});

test('store setup probes first, keeps the prior configuration on failure, and signs deliveries with the store secret', async t => {
  const previous = process.env.AUTH_REFRESH_PEPPER;
  process.env.AUTH_REFRESH_PEPPER = randomBytes(32).toString('hex');
  t.after(() => {
    if (previous === undefined) delete process.env.AUTH_REFRESH_PEPPER;
    else process.env.AUTH_REFRESH_PEPPER = previous;
  });
  const secret = randomBytes(32).toString('hex');
  const endpoint = 'https://connector.example/events';
  const actor = { userId: 'merchant', sessionId: 'test-session' };
  let row: { enabled: boolean; connectorEndpoint: string; connectorSecret: string } | undefined;
  let responseStatus = 202;
  const events: string[] = [];
  t.mock.method(transport, 'storeConnectorFetch', async (url: string, init: RequestInit) => {
    assert.equal(url, endpoint);
    const headers = new Headers(init.headers);
    const event = JSON.parse(String(init.body));
    const expected = createHmac('sha256', secret).update(headers.get('X-LingDian-Timestamp') + '.' + init.body).digest('hex');
    assert.equal(headers.get('X-LingDian-Signature'), 'sha256=' + expected);
    assert.equal(event.store_id, 'store-a');
    if (event.event_type === 'connector.test') assert.equal(event.order, undefined);
    events.push(event.event_type);
    return new Response(null, { status: responseStatus });
  });
  const db = {
    store: { findUnique: async () => ({ id: 'store-a' }) },
    storeIntegration: {
      findMany: async () => row ? [{ provider: 'CASHIER', ...row }] : [],
      findUnique: async (args: { where: { storeId_provider: { storeId: string } } }) =>
        args.where.storeId_provider.storeId === 'store-a' ? row : null,
    },
    $transaction: (work: (tx: unknown) => Promise<void>) => work({
      storeIntegration: { upsert: async ({ update }: { update: NonNullable<typeof row> }) => { row = update; } },
      authAuditLog: { create: async () => undefined },
    }),
  };
  const catalog = new IntegrationCatalogService(db as never, { resolveRequestedStoreId: (id: string) => id } as never);
  Object.assign(catalog, { settings: [{ provider: 'CASHIER', deploymentEnabled: true }] });
  const input = { endpoint, signing_secret: secret };
  const result = await catalog.connect('store-a', 'CASHIER', input, actor);
  assert.equal(result.connector_endpoint, endpoint);
  assert.ok(result.enabled);
  assert.ok(row?.connectorSecret && !row.connectorSecret.includes(secret));
  assert.ok(!JSON.stringify(result).includes(row.connectorSecret));
  assert.throws(() => transport.openConnectorSecret(row!.connectorSecret, JSON.stringify(['store-b', 'CASHIER', endpoint])));
  const before = row;
  responseStatus = 403;
  await assert.rejects(catalog.connect('store-a', 'CASHIER', input, actor));
  assert.equal(row, before);
  responseStatus = 204;
  assert.equal(await catalog.adapter('store-b', 'CASHIER'), undefined);
  const adapter = await catalog.adapter('store-a', 'CASHIER');
  assert.ok(adapter);
  await adapter.deliver({ event_type: 'order.created', event_id: 'order-test', store_id: 'store-a' } as never);
  assert.deepEqual(events, ['connector.test', 'connector.test', 'order.created']);
});
