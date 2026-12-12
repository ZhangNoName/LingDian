import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const entry = join(import.meta.dirname, 'lingdian.mjs');
const env = {
  ...getDefaultEnvironment(),
  LINGDIAN_STORE_ID: 'store-1',
  LINGDIAN_MERCHANT_TOKEN: 'test-merchant-session',
};
const menu = {
  store: { id: 'store-1', name: '测试门店', status: 'open', dineInEnabled: true, pickupEnabled: true },
  categories: [{
    name: '热饮',
    products: [{
      name: '拿铁',
      skus: [{ id: 'large', sku_name: '大杯', price: 12.5, is_active: true, is_default: true }],
      selection_groups: [{
        is_enabled: true, target_variant_id: 'large',
        group: {
          id: 'milk', name: '牛奶', is_active: true, is_required: true, min_select: 0, max_select: 3,
          selection_mode: 'SINGLE',
          options: [
            { id: 'oat', name: '燕麦奶', price_delta: 1.25, is_active: true },
            { id: 'hidden', name: '不可选', price_delta: 0, is_active: false },
          ],
        },
      }],
    }],
  }],
};
const cart = {
  orderType: 'pickup',
  items: [{ skuId: 'large', quantity: 2, selections: [{ selectionGroupId: 'milk', selectionOptionId: 'oat' }] }],
};
const quote = {
  payableCents: 2750,
  items: [{ skuId: 'large', skuName: '大杯', productName: '拿铁', quantity: 2, unitCents: 1375, subtotalCents: 2750 }],
};
const placed = {
  id: 'order-1', order_no: 'LDPS123', order_source: 'POS', store_id: 'store-1', order_type: 'PICKUP',
  customer_name: 'private-name', customer_mobile: 'private-phone', status_logs: [{ note: 'private-note' }],
  payable_amount: 27.5, status: 'PENDING_PAYMENT',
  items: [{
    sku_id: 'large', product_name: '拿铁', sku_name: '大杯', unit_price: 12.5, subtotal: 27.5, quantity: 2,
    selections: [{ group_name: '牛奶', option_name: '燕麦奶', quantity: 1 }],
  }],
};

async function fixture(t) {
  const requests = [];
  const api = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    requests.push({ method: req.method, path: req.url, headers: req.headers, body: parts.length && JSON.parse(Buffer.concat(parts)) });
    const data = {
      '/api/merchant/pos/menu': menu,
      '/api/merchant/pos/quote': quote,
      '/api/merchant/pos/orders': placed,
      '/api/merchant/orders/order-1': placed,
      '/api/merchant/orders/customer': { ...placed, order_source: 'APP' },
    }[req.url];
    res.setHeader('Content-Type', 'application/json');
    if (req.url.endsWith('/expired')) res.statusCode = 401;
    res.end(JSON.stringify(data ? { code: 0, data } : { code: 2003, msg: 'private-data' }));
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  t.after(() => {
    api.close();
    api.closeAllConnections();
  });
  return {
    requests,
    config: { ...env, LINGDIAN_API_BASE: 'http://127.0.0.1:' + api.address().port + '/api/' },
  };
}

async function cli(config, args, input) {
  const child = spawn(process.execPath, [entry, ...args], { env: config, windowsHide: true, timeout: 15_000 });
  const stdout = [], stderr = [];
  child.stdout.on('data', chunk => stdout.push(chunk));
  child.stderr.on('data', chunk => stderr.push(chunk));
  child.stdin.end(input === undefined ? undefined : JSON.stringify(input));
  const [code] = await once(child, 'close');
  const output = Buffer.concat(stdout).toString();
  const error = Buffer.concat(stderr).toString();
  assert.doesNotMatch(output + error, /private-|test-merchant-session/);
  if (code === 0) assert.equal(error, '');
  else assert.equal(output, '');
  return { code, data: JSON.parse(output || error) };
}

test('SW CLI inspection is local and side effects require opt-in plus --confirm', async t => {
  const { config, requests } = await fixture(t);
  const inspection = await cli(config, ['inspect']);
  assert.equal(inspection.data.protocolVersion, '1');
  assert.deepEqual(inspection.data.commands, ['pos menu', 'pos quote', 'pos order']);
  const write = { ...config, LINGDIAN_POS_ALLOW_SUBMIT: '1' };
  assert.equal((await cli(config, ['pos', 'submit', '--confirm'])).code, 1);
  assert.match((await cli(write, ['pos', 'submit'])).data.error, /--confirm/);
  assert.equal((await cli(config, ['pos', 'order', '--input', '{"orderId":".."}'])).code, 1);
  assert.equal((await cli(config, ['pos', 'menu', '--input', '{"storeId":"other"}'])).code, 1);
  assert.equal(requests.length, 0);

  const { data } = await cli(config, ['pos', 'quote', '--input', '-'], { ...cart, remark: '分装' });
  assert.equal(data.payableCents, 2750);
  assert.equal(data.draft.expectedPayableCents, 2750);
  assert.equal(data.draft.items[0].expectedUnitCents, 1375);
  assert.equal(data.draft.remark, '分装');
  assert.deepEqual(requests[0].body, cart);
  const submit = ['pos', 'submit', '--input', '-', '--confirm'];
  assert.equal((await cli(write, submit, { ...data.draft, storeId: 'other' })).code, 1);
  for (let i = 0; i < 2; i++) {
    const result = await cli(write, submit, data.draft);
    assert.equal(result.data.orderId, 'order-1');
    assert.equal(result.data.items[0].unitCents, 1375);
  }
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[1].body, requests[2].body);
  assert.equal(requests[1].body.storeId, undefined);
  assert.equal(requests[1].body.clientRequestId, data.draft.clientRequestId);
  assert.match(requests[1].body.clientRequestId, /^[a-f\d-]{36}$/);
  for (const request of requests) {
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.authorization, 'Bearer ' + env.LINGDIAN_MERCHANT_TOKEN);
    assert.equal(request.headers['x-store-id'], 'store-1');
  }
});

test('CLI reports scoped POS orders, API errors and expired access without exposing raw responses', async t => {
  const { config } = await fixture(t);
  const query = orderId => cli(config, ['pos', 'order', '--input', JSON.stringify({ orderId })]);
  assert.equal((await query('order-1')).data.status, 'PENDING_PAYMENT');
  assert.match((await query('customer')).data.error, /POS/);
  assert.match((await query('expired')).data.error, /失效/);
  assert.match((await query('conflict')).data.error, /冲突/);
  assert.equal((await cli({ ...env, LINGDIAN_MERCHANT_TOKEN: '' }, ['pos', 'menu'])).code, 1);
  assert.equal((await cli({ ...env, LINGDIAN_API_BASE: 'http://example.invalid/api' }, ['pos', 'menu'])).code, 1);
  assert.equal((await cli({ ...env, LINGDIAN_MCP_TOKEN: '' }, ['mcp', '--http'])).code, 1);
});

function mcpClient(t) {
  const client = new Client({ name: 'pos-test', version: '1.0.0' });
  t.after(() => client.close());
  return client;
}

test('MCP stdio child negotiates discovery, pricing, menu options, and input validation', async t => {
  const { config, requests } = await fixture(t);
  const client = mcpClient(t);
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry, 'mcp'], env: config }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name), ['lingdian_pos_menu', 'lingdian_pos_quote', 'lingdian_pos_order']);
  assert.ok(tools.every(tool => tool.annotations.readOnlyHint));
  const result = await client.callTool({ name: 'lingdian_pos_menu', arguments: { keyword: '大杯' } });
  const product = result.structuredContent.items[0];
  assert.equal(product.skus[0].priceCents, 1250);
  assert.equal(product.groups[0].min, 1);
  assert.equal(product.groups[0].max, 1);
  assert.equal(product.groups[0].options.length, 1);
  assert.equal(product.groups[0].options[0].deltaCents, 125);
  const invalid = await client.callTool({ name: 'lingdian_pos_quote', arguments: { ...cart, items: [] } });
  assert.equal(invalid.isError, true);
  const priced = await client.callTool({ name: 'lingdian_pos_quote', arguments: cart });
  assert.equal(priced.structuredContent.payableCents, 2750);
  assert.equal(requests.length, 2);
});

test('SW Streamable HTTP client can confirm a quote while MCP credentials stay separate', async t => {
  const { config, requests } = await fixture(t);
  const token = 'test-only-ephemeral-bridge-credential';
  const child = spawn(process.execPath, [entry, 'mcp', '--http'], {
    env: { ...config, LINGDIAN_MCP_TOKEN: token, LINGDIAN_POS_ALLOW_SUBMIT: '1', LINGDIAN_MCP_PORT: '0' },
    windowsHide: true,
  });
  t.after(() => { child.kill(); });
  const lines = createInterface({ input: child.stderr });
  const [ready] = await once(lines, 'line', { signal: AbortSignal.timeout(15_000) });
  assert.match(ready, /^LingDian MCP http:\/\/127\.0\.0\.1:\d+\/mcp$/);
  const url = new URL(ready.split(' ').at(-1));
  const headers = { Authorization: 'Bearer ' + token };
  assert.equal((await fetch(url, { method: 'POST' })).status, 401);
  assert.equal((await fetch(url, { method: 'POST', headers: { ...headers, Origin: 'https://example.invalid' } })).status, 403);
  assert.equal((await fetch(url, { headers })).status, 405);
  const client = mcpClient(t);
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
  const { tools } = await client.listTools();
  assert.equal(tools.find(tool => tool.name === 'lingdian_pos_submit').annotations.readOnlyHint, false);
  const { structuredContent } = await client.callTool({ name: 'lingdian_pos_quote', arguments: cart });
  const call = { name: 'lingdian_pos_submit', arguments: { draft: structuredContent.draft } };
  assert.equal((await client.callTool(call)).isError, true);
  call.arguments.confirm = true;
  const result = await client.callTool(call);
  assert.equal(result.structuredContent.orderId, 'order-1');
  assert.doesNotMatch(JSON.stringify(result), /private-/);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].headers.authorization, 'Bearer ' + env.LINGDIAN_MERCHANT_TOKEN);
});
