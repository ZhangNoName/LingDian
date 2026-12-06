import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { OrderDetailContract } from '@lingdian/contracts';
import { LocalPrintersService } from './local-printers.service';
import { formatReceipt, readStoredReceipt } from './receipt-format';
import { orderReceipt, testReceipt } from './receipt';

test('ticket text prints order snapshots, marks reprints and excludes terminal control characters', () => {
  const order = { store_name: '测试店', order_no: 'A123', pickup_code: 'A01', created_at: '2026-01-01T00:00:00Z',
    order_type: 'PICKUP', total_amount: 20, payable_amount: 0, payment_required: false, customer_mobile: 'private-phone',
    items: [{ product_name: '奶茶\x1b', sku_name: '大杯', quantity: 2, unit_price: 8, subtotal: 20,
      selections: [{ group_name: '甜度', option_name: '少糖', quantity: 1, price_delta: 2 }], remark: '分装' }], remark: '带走',
  } as OrderDetailContract;
  const formatted = orderReceipt(order, false);
  const original = formatted.receipt;
  for (const label of ['测试店', 'A123', 'A01', '奶茶', '大杯', '¥10.00 ×2', '少糖', '分装', '带走', '¥20.00']) assert.ok(original.includes(label));
  assert.doesNotMatch(original, /订单号|下单时间|取餐号|规格|商品备注|订单备注|甜度|合计|小计|补打|应付|private-phone|\x1b/);
  assert.match(original, /2件 +¥20\.00\n带走$/);
  const footer = '如有不满意，欢迎联系值班店长。\n请到一楼服务台找王店长';
  const delivery = { ...order, order_type: 'TAKEOUT' as const, customer_name: '陈先生', delivery_address: '一楼' };
  const date = new Date(order.created_at);
  for (const ticket of [orderReceipt(delivery, false, footer), orderReceipt(delivery, true, footer), testReceipt('门店', date, footer)]) {
    assert.ok(ticket.receipt.endsWith(footer));
    assert.doesNotMatch(ticket.receipt, /收件人|配送地址|测试时间|示例合计/);
  }
  assert.match(orderReceipt(delivery, true, footer).receipt, /陈先生 private-phone\n一楼\n—/);
  assert.deepEqual(orderReceipt(order, false, '  '), formatted);
  const discounted = orderReceipt({ ...order, payment_required: true, payable_amount: 16 }, false);
  assert.match(discounted.receipt, /¥20\.00\n2件 +¥16\.00/);
  assert.match(orderReceipt(order, true).receipt, /补打/);
  assert.deepEqual(readStoredReceipt(JSON.stringify(formatted)), formatted);
  assert.deepEqual(readStoredReceipt('旧版小票'), { receipt: '旧版小票' });
  assert.match(testReceipt('门店').receipt, /门店\n打印测试小票/);
});

test('RTF escapes store and order fields and preserves Unicode in the fallback', () => {
  const name = String.raw`香辣堡 {\b 大份} 🍔`;
  const receipt = formatReceipt([['product', name], ['price', '¥12.30 ×2', '¥24.60']]);
  assert.ok(receipt.receipt.includes(name));
  assert.ok(receipt.rtf?.includes(String.raw`\{\\b `));
  assert.ok(receipt.rtf?.includes(String.raw`\u-10180?\u-8364?`));
  assert.match(receipt.rtf!, /\\tab /);
  assert.deepEqual(readStoredReceipt('{"receipt":老店'), { receipt: '{"receipt":老店' });
});

test('receipt device pairing is single-use; claims and acknowledgements stay within the authenticated store', async () => {
  const store = 'only-this-store', auth = 'Bearer ' + randomBytes(32).toString('hex');
  let device: string | undefined, issued: string | undefined, state = 'PENDING';
  const db = {
    localPrinter: {
      upsert: async ({ update }: { update: { pairingHash: string } }) => { issued = update.pairingHash; },
      count: async ({ where }: { where: { deviceHash: string; storeId: string } }) => Number(where.storeId === store && where.deviceHash === device),
      updateMany: async ({ where, data }: { where: { storeId: string; pairingHash?: string; deviceHash?: string }; data: { deviceHash?: string } }) => {
        if (where.storeId !== store) return { count: 0 };
        if (where.pairingHash && issued === where.pairingHash) { device = data.deviceHash; issued = undefined; return { count: 1 }; }
        return { count: Number(!!device && device === where.deviceHash) };
      },
    },
    localPrintJob: { updateMany: async ({ where, data }: { where: { storeId: string; status: string; claimedBy?: string }; data: {status: string} }) => {
      if (where.storeId !== store || where.status !== state || (where.claimedBy && where.claimedBy !== device)) return { count: 0 };
      state = data.status;
      return { count: 1 };
    } },
    $transaction: (work: (tx: unknown) => Promise<unknown>) => work(db),
  };
  const service = new LocalPrintersService(db as never);
  const { ticket } = await service.pair(store);
  assert.notEqual(ticket, issued);
  await service.enroll(store, ticket, 'USB', auth);
  await assert.rejects(service.enroll(store, ticket, 'other', 'Bearer ' + randomBytes(32).toString('hex')));
  await assert.rejects(service.start('foreign-store', 'job', auth));
  const job = randomUUID();
  const claims = await Promise.all([service.start(store, job, auth), service.start(store, job, auth)]);
  assert.equal(claims.filter(x => x.acquired).length, 1);
  await service.finish(store, job, 'SUBMITTED', auth);
  await service.finish(store, job, 'SUBMITTED', auth);
  assert.equal(state, 'SUBMITTED');
  assert.equal((await service.start(store, job, auth)).acquired, false);
});
