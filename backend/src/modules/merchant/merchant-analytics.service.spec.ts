import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { Prisma } from '@lingdian/db';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { AnalyticsQueryDto, analyticsPeriod } from './dto/analytics-query.dto';
import { MerchantAnalyticsService } from './merchant-analytics.service';
import { MerchantStoreScope } from './merchant-store-scope';

const merchant: AuthenticatedUser = {
  userId: 'm', sessionId: 's', audience: 'merchant-api', roles: ['MERCHANT'], merchantStoreIds: ['s1'],
};
const query = { fromDate: '2026-12-10', toDate: '2026-12-12', timeZone: 'Asia/Shanghai' };
const empty = {
  paidOrders: 0, salesCents: 0, totalOrders: 0, refundedOrders: 0,
  receiptCount: 0, purchaseCents: 0, manualReceipts: 0,
};

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE orders(id, storeId, status, isDeleted, createdAt, paymentRequired, payableAmount);
    CREATE TABLE order_items(orderId, productId, skuId, productName, skuName, quantity, subtotal);
    CREATE TABLE purchase_orders(id, storeId, supplierId, supplierName, supplierCode, status);
    CREATE TABLE purchase_receipts(id, storeId, orderId, createdAt, totalCostCents);
    CREATE TABLE purchase_order_lines(id, storeId, orderId, itemId, itemName, itemCode, unit);
    CREATE TABLE purchase_receipt_lines(receiptId, storeId, orderLineId, quantity, costCents);
    CREATE TABLE inventory_movements(storeId, createdAt, kind, purchaseReceiptId);
  `);
  let calls = 0;
  const tx = {
    $queryRaw: async (stmt: Prisma.Sql) => {
      calls++;
      return db.prepare(stmt.sql).all(...stmt.values.map(v => v instanceof Date ? v.toISOString() : v as number | string));
    },
  };
  const prisma = {
    $transaction: (run: (db: typeof tx) => unknown, options: { isolationLevel: string }) => {
      assert.equal(options.isolationLevel, 'RepeatableRead');
      return run(tx);
    },
  };
  const scope = new MerchantStoreScope({ resolveStoreIds: (ids: string[]) => ids } as never);
  const service = new MerchantAnalyticsService(prisma as never, scope);
  return { db, calls: () => calls, service };
}

test('sales align with dashboard eligibility and compare half-open calendar periods with zero-filled gaps', async t => {
  const { db, service } = fixture();
  t.after(() => db.close());
  db.exec(`
    INSERT INTO orders VALUES
      ('tooOld', 's1', 'PAID', 0, '2026-12-06T15:59:59.999Z', 1, 99),
      ('prev', 's1', 'PAID', 0, '2026-12-06T16:00:00.000Z', 1, 1.09),
      ('prev2', 's1', 'REFUNDED', 0, '2026-12-09T15:59:59.999Z', 1, 2),
      ('a', 's1', 'READY', 0, '2026-12-09T16:00:00.000Z', 1, 22.09),
      ('b', 's1', 'COMPLETED', 0, '2026-12-10T15:59:59.999Z', 1, 10.01),
      ('c', 's1', 'REFUNDED', 0, '2026-12-11T16:00:00.000Z', 1, 10),
      ('d', 's1', 'PENDING_PAYMENT', 0, '2026-12-11T16:00:00.000Z', 1, 12),
      ('e', 's1', 'COMPLETED', 0, '2026-12-11T16:00:00.000Z', 0, 22),
      ('deleted', 's1', 'PAID', 1, '2026-12-11T16:00:00.000Z', 1, 12),
      ('end', 's1', 'PAID', 0, '2026-12-12T16:00:00.000Z', 1, 99),
      ('foreign', 's2', 'PAID', 0, '2026-12-11T16:00:00.000Z', 1, 99);
    INSERT INTO order_items VALUES
      ('a', 'p1', null, 'Tea', null, 1, 22.09),
      ('b', 'p2', 'sku', 'Coffee', 'M', 3, 10.01),
      ('prev', 'p1', null, 'Tea', null, 9, 111),
      ('e', 'p1', null, 'Tea', null, 9, 111),
      ('c', 'p1', null, 'Tea', null, 9, 111),
      ('foreign', 'p1', null, 'Tea', null, 9, 111);
  `);
  const result = await service.snapshot(merchant, 's1', query);
  assert.equal(result.startAt, '2026-12-09T16:00:00.000Z');
  assert.equal(result.endAt, '2026-12-12T16:00:00.000Z');
  assert.deepEqual(result.previous, { ...empty, paidOrders: 1, totalOrders: 2, refundedOrders: 1, salesCents: 109 });
  assert.deepEqual(result.days, [
    { ...empty, date: '2026-12-10', totalOrders: 2, paidOrders: 2, salesCents: 3210 },
    { ...empty, date: '2026-12-11' },
    { ...empty, date: '2026-12-12', totalOrders: 3, refundedOrders: 1 },
  ]);
  assert.deepEqual(result.products, [
    { productName: 'Tea', skuName: null, quantity: 1, amountCents: 2209 },
    { productName: 'Coffee', skuName: 'M', quantity: 3, amountCents: 1001 },
  ]);
});

test('purchases retain partial receipts, snapshot groups and booked cents, with manual entries counted separately', async t => {
  const { db, service } = fixture();
  t.after(() => db.close());
  db.exec(`
    INSERT INTO purchase_orders VALUES
      ('a','s1','sup','Old','s','CANCELLED'), ('b','s1','sup','New','s','PARTIAL'),
      ('c','s2','other','Other','o','RECEIVED'), ('d','s1','other','Pending','x','OPEN');
    INSERT INTO purchase_receipts VALUES
      ('r0','s1','a','2026-12-09T15:59:59.999Z',445),
      ('r1','s1','a','2026-12-09T16:00:00.000Z',450),
      ('r2','s1','a','2026-12-09T16:00:00.001Z',150),
      ('r3','s1','b','2026-12-12T15:59:59.999Z',301),
      ('r4','s2','c','2026-12-12T15:59:59.999Z',900),
      ('r5','s1','a','2026-12-12T16:00:00.000Z',400);
    INSERT INTO purchase_order_lines VALUES
      ('l1','s1','a','i1','Milk','m','L'), ('l2','s1','a','i2','Sugar','s','kg'),
      ('l3','s1','b','i1','Milk','m','L'), ('l4','s2','c','i3','Foreign','f','g');
    INSERT INTO purchase_receipt_lines VALUES
      ('r0','s1','l1',1000,445), ('r1','s1','l1',1234,300), ('r1','s1','l2',500,150),
      ('r2','s1','l1',555,150), ('r3','s1','l3',1000,301), ('r4','s2','l4',1000,900),
      ('r5','s1','l1',1000,400);
    INSERT INTO inventory_movements VALUES
      ('s1','2026-12-09T15:59:59.999Z','RECEIVE',null),
      ('s1','2026-12-09T16:00:00.000Z','RECEIVE','r1'),
      ('s1','2026-12-10T16:00:00.000Z','RECEIVE',null),
      ('s1','2026-12-10T16:00:00.000Z','ISSUE',null),
      ('s2','2026-12-10T16:00:00.000Z','RECEIVE',null);
  `);
  const result = await service.snapshot(merchant, undefined, query);
  assert.deepEqual(result.previous, { ...empty, receiptCount: 1, purchaseCents: 445, manualReceipts: 1 });
  assert.deepEqual(result.days, [
    { ...empty, date: '2026-12-10', receiptCount: 2, purchaseCents: 600 },
    { ...empty, date: '2026-12-11', manualReceipts: 1 },
    { ...empty, date: '2026-12-12', receiptCount: 1, purchaseCents: 301 },
  ]);
  assert.deepEqual(result.suppliers, [
    { supplierId: 'sup', supplierName: 'Old', receiptCount: 2, costCents: 600 },
    { supplierId: 'sup', supplierName: 'New', receiptCount: 1, costCents: 301 },
  ]);
  assert.deepEqual(result.materials, [
    { itemId: 'i1', itemName: 'Milk', unit: 'L', quantity: 2.789, costCents: 751, receiptCount: 3 },
    { itemId: 'i2', itemName: 'Sugar', unit: 'kg', quantity: 0.5, costCents: 150, receiptCount: 1 },
  ]);
});

test('each single-day ranking stops at ten without truncating either the daily amount or the order count', async t => {
  const { db, service } = fixture();
  t.after(() => db.close());
  const order = db.prepare("INSERT INTO orders VALUES (?, 's1', 'PAID', 0, '2026-12-09T16:00:00.000Z', 1, ?)");
  const sale = db.prepare('INSERT INTO order_items VALUES (?, ?, null, ?, null, 1, ?)');
  const purchase = db.prepare("INSERT INTO purchase_orders VALUES (?, 's1', ?, ?, ?, 'RECEIVED')");
  const receipt = db.prepare("INSERT INTO purchase_receipts VALUES (?, 's1', ?, '2026-12-09T16:00:00.000Z', ?)");
  const material = db.prepare("INSERT INTO purchase_order_lines VALUES (?, 's1', ?, ?, ?, ?, 'kg')");
  const received = db.prepare("INSERT INTO purchase_receipt_lines VALUES (?, 's1', ?, 1000, ?)");
  for (let n = 1; n <= 11; n++) {
    const id = String(n);
    order.run(id, n);
    sale.run(id, id, id, n);
    purchase.run(id, id, id, id);
    receipt.run(id, id, n);
    material.run(id, id, id, id, id);
    received.run(id, id, n);
  }
  db.exec("INSERT INTO inventory_movements VALUES ('s1', '2026-12-09T16:00:00.000Z', 'RECEIVE', null)");
  const result = await service.snapshot(merchant, 's1', { ...query, toDate: query.fromDate });
  assert.deepEqual(result.days, [{
    date: query.fromDate, salesCents: 6600, paidOrders: 11, totalOrders: 11, refundedOrders: 0,
    purchaseCents: 66, receiptCount: 11, manualReceipts: 1,
  }]);
  const ranked = ['11', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
  assert.deepEqual(result.products.map(row => row.productName), ranked);
  assert.deepEqual(result.materials.map(row => row.itemId), ranked);
  assert.deepEqual(result.suppliers.map(row => row.supplierId), ranked);
});

test('scope and valid bounded local dates are required before data access', async t => {
  const { db, service, calls } = fixture();
  t.after(() => db.close());
  await assert.rejects(service.snapshot(merchant, 's2', query), /not authorized/);
  await assert.rejects(service.snapshot({ ...merchant, merchantStoreIds: ['s1', 's2'] }, undefined, query), /Select a store/);
  for (const patch of [{ fromDate: '2026-12-13' }, { fromDate: '2026-02-30' }, { fromDate: '2025-12-11' }, { timeZone: 'bad' }]) {
    await assert.rejects(service.snapshot(merchant, 's1', { ...query, ...patch }), /analytics.invalidPeriod/);
  }
  for (const patch of [{ fromDate: ['2026-12-10'] }, { toDate: '12/12/2026' }, { timeZone: '+08:00' }, { timeZone: 'bad' }]) {
    assert.ok(validateSync(plainToInstance(AnalyticsQueryDto, { ...query, ...patch })).length > 0);
  }
  assert.equal(calls(), 0);
});

test('a leap year requires only four aggregate queries and day boundaries follow DST', async t => {
  const { db, service, calls } = fixture();
  t.after(() => db.close());
  const timeZone = 'America/New_York';
  const march = analyticsPeriod({ fromDate: '2026-03-09', toDate: '2026-03-09', timeZone });
  assert.equal(march.previousStart.toISOString(), '2026-03-08T05:00:00.000Z');
  assert.equal(march.start.toISOString(), '2026-03-09T04:00:00.000Z');
  db.exec(`INSERT INTO orders VALUES
    ('a','s1','PAID',0,'2024-03-11T03:59:59.999Z',1,5),
    ('b','s1','PAID',0,'2024-03-11T04:00:00.000Z',1,2)`);
  const report = await service.snapshot(merchant, 's1', { fromDate: '2024-01-01', toDate: '2024-12-31', timeZone });
  assert.equal(report.days.length, 366);
  assert.equal(report.days.find(day => day.date === '2024-03-10')?.salesCents, 500);
  assert.equal(report.days.find(day => day.date === '2024-03-11')?.salesCents, 200);
  assert.equal(calls(), 4);
});

test('rejects an unsafe current period total even if individual daily amounts are safe', async t => {
  const { db, service } = fixture();
  t.after(() => db.close());
  db.exec(`INSERT INTO purchase_receipts VALUES
    ('a','s1','o','2026-12-09T16:00:00.000Z',9007199254740990),
    ('b','s1','o','2026-12-10T16:00:00.000Z',5)`);
  await assert.rejects(service.snapshot(merchant, 's1', query), /analytics.tooLarge/);
});
