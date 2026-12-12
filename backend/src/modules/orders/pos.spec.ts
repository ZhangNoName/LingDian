import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { PosOrderInput, PosQuoteInput } from '@lingdian/contracts';
import type { Prisma } from '@lingdian/db';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { MerchantGuard } from '../../common/auth/merchant.guard';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { MerchantStoreScope } from '../merchant/merchant-store-scope';
import { PosOrderDto, PosQuoteDto } from './dto/pos-order.dto';
import { OrdersService } from './orders.service';
import { PosController } from './pos.controller';

const merchant: AuthenticatedUser = {
  userId: 'operator', sessionId: 'session', roles: ['MERCHANT'], audience: 'merchant-api',
  merchantStoreIds: ['store-b', 'store-a'],
};
const basket: PosQuoteInput = {
  orderType: 'dine_in',
  items: [
    { skuId: 'a', quantity: 2, selections: [{ selectionOptionId: 'milk', quantity: 2 }] },
    { skuId: 'a', quantity: 1, remark: '少冰' },
  ],
};
const checkout: PosOrderInput = {
  orderType: basket.orderType,
  items: basket.items.map((item, i) => ({ ...item, expectedUnitCents: i === 0 ? 1230 : 1210 })),
  clientRequestId: 'request-100', expectedPayableCents: 3670, remark: '桌号 6',
};

test('merchant POS routes scope requests to an authorized selection before reading the menu or handling carts', async () => {
  assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, PosController), [AccessTokenGuard, MerchantGuard]);
  const scope = new MerchantStoreScope({ resolveStoreIds: (ids: string[]) => ids } as never);
  const products = { getCurrentMenu: async (id: string) => ({ store: { id }, categories: [] }) };
  const controller = new PosController(scope, products as never, {} as never);
  await assert.rejects(controller.menu(merchant), { status: 400 });
  await assert.rejects(controller.menu(merchant, 'store-x'), { status: 403 });
  assert.throws(() => controller.quote(basket, merchant, 'store-x'), { status: 403 });
  assert.throws(() => controller.create(checkout, merchant, 'store-x'), { status: 403 });
  assert.deepEqual(await controller.menu(merchant, 'store-b'), {
    store: { id: 'store-b' }, categories: [], paymentRequired: true,
  });
});

test('POS validation requires confirmed line prices, total and retry key only on submit', () => {
  const validate = (dto: object) => validateSync(dto, { whitelist: true, forbidNonWhitelisted: true });
  assert.deepEqual(validate(plainToInstance(PosQuoteDto, basket)), []);
  assert.deepEqual(validate(plainToInstance(PosOrderDto, checkout)), []);
  assert.ok(validate(plainToInstance(PosQuoteDto, checkout)).length);
  for (const patch of [
    { clientRequestId: undefined }, { clientRequestId: '   ' }, { expectedPayableCents: null },
    { paymentChannel: 'wechat' }, { orderType: 'takeout' }, { storeId: 'store-b' }, { orderSource: 'APP' },
    { items: [] }, { items: basket.items }, { items: [checkout.items] },
    { items: [{ ...checkout.items[0], quantity: 1.2 }] },
    { items: [{ ...checkout.items[0], selections: [{ selectionOptionId: 'milk', quantity: 0 }] }] },
  ]) {
    assert.ok(validate(plainToInstance(PosOrderDto, { ...checkout, ...patch })).length, JSON.stringify(patch));
  }
});

function fixture() {
  const group = { id: 'extras', name: '加料', minSelect: 0, maxSelect: 2, isRequired: false, selectionMode: 'MULTIPLE' };
  const store = { status: 'OPEN', dineInEnabled: true, pickupEnabled: true };
  const stores = {
    resolveRequestedStoreId: (id: string) => id,
    resolveCurrentStore: async () => store,
  };
  const events: string[] = [];
  const records = new Map<string, unknown>();
  const tx = {
    productSKU: { findMany: async ({ where }: Prisma.ProductSKUFindManyArgs) => {
      assert.deepEqual(where?.id, { in: ['a'] });
      assert.deepEqual(where?.product, { storeId: 'store-a', category: { storeId: 'store-a', isVisible: true } });
      return [{
        id: 'a', productId: 'p', price: 12.1, skuName: '大杯',
        selectionBindings: [{ groupId: group.id, group }],
        product: { name: '拿铁', status: 'ACTIVE', selectionBindings: [] },
      }];
    } },
    selectionOption: { findMany: async () => [{
      id: 'milk', groupId: group.id, name: '牛奶', priceDelta: 0.1, optionType: 'VARIANT',
      referencedSkuId: 'm', referencedSku: { skuName: '份', isActive: true, product: { storeId: 'store-a', status: 'ACTIVE' } },
    }] },
    pickupCodeSequence: { upsert: async () => {
      events.push('code');
      return { lastValue: 1 };
    } },
    order: {
      findFirst: async ({ where }: Prisma.OrderFindFirstArgs) => {
        assert.equal(where?.storeId, 'store-a');
        assert.equal(where?.orderSource, 'POS');
        return records.get(String(where?.orderNo)) ?? null;
      },
      create: async ({ data }: { data: any }) => {
        if (records.has(data.orderNo)) throw Object.assign(new Error('Concurrent order'), { code: 'P2002' });
        assert.equal(data.customerUserId, undefined);
        assert.equal(data.customerMobile, '');
        assert.equal(data.statusLogs.create[0].operatorName, 'operator');
        assert.equal(data.paymentRequired, true);
        const row = {
          ...data, id: 'order-1', createdAt: new Date(), updatedAt: new Date(), store: { name: '门店', code: 'a' },
          items: data.items.create.map((item: any) => ({ ...item, selections: item.selections.create })),
          statusLogs: [],
        };
        records.set(row.orderNo, row);
        return row;
      },
    },
  };
  const prisma = { ...tx, $transaction: async (run: (client: typeof tx) => unknown) => run(tx) };
  const stock = {
    reserve: async (client: unknown, _order: unknown, lines: unknown, actorId: string) => {
      assert.equal(client, tx);
      assert.equal(actorId, 'operator');
      assert.deepEqual(lines, [{ skuId: 'a', quantity: 2 }, { skuId: 'm', quantity: 4 }, { skuId: 'a', quantity: 1 }]);
      events.push('reserve');
    },
  };
  const outbox = { enqueueOrderCreated: async () => events.push('outbox'), kick() {} };
  const printer = { enqueueOrder: async () => events.push('print') };
  const orders = new OrdersService(
    prisma as never, {} as never, stores as never, {} as never, stock as never,
    outbox as never, undefined, printer as never,
  );
  return { orders, events, store, records };
}

test('POS quote uses integer cents, keeps repeated SKUs separate and has no checkout side effects', async () => {
  const { orders, events, store } = fixture();
  assert.deepEqual(await orders.quotePosOrder('store-a', basket), {
    payableCents: 3670,
    items: [
      { skuId: 'a', productName: '拿铁', skuName: '大杯', quantity: 2, unitCents: 1230, subtotalCents: 2460 },
      { skuId: 'a', productName: '拿铁', skuName: '大杯', quantity: 1, unitCents: 1210, subtotalCents: 1210 },
    ],
  });
  await assert.rejects(orders.quotePosOrder('store-a', {
    ...basket, items: [{ skuId: 'a', quantity: 1, selections: [{ selectionOptionId: 'milk', quantity: 3 }] }],
  }), /Invalid selection count/);
  store.dineInEnabled = false;
  await assert.rejects(orders.quotePosOrder('store-a', basket), /Store is not available/);
  store.status = 'CLOSED';
  await assert.rejects(orders.quotePosOrder('store-a', { ...basket, orderType: 'pickup' }), /Store is not available/);
  assert.deepEqual(events, []);
});

test('POS submit rejects changed unit or total amounts before allocating a code', async () => {
  const { orders, events } = fixture();
  for (const patch of [
    { expectedPayableCents: 3669 },
    { items: checkout.items.map(row => ({ ...row, expectedUnitCents: 1200 })) },
  ]) {
    await assert.rejects(orders.createPosOrder('store-a', { ...checkout, ...patch }, merchant.userId),
      { status: 409, response: { data: { reason: 'POS_PRICE_CHANGED' }, message: '订单金额已更新，请核对后重新提交。' } });
  }
  assert.deepEqual(events, []);
});

test('concurrent walk-in submissions produce one payable POS order, reservation and receipt even with customer payments disabled', async t => {
  const old = process.env.ORDER_PAYMENT_REQUIRED;
  process.env.ORDER_PAYMENT_REQUIRED = 'false';
  t.after(() => {
    if (old === undefined) delete process.env.ORDER_PAYMENT_REQUIRED;
    else process.env.ORDER_PAYMENT_REQUIRED = old;
  });
  const { orders, events, store, records } = fixture();
  const submit = () => orders.createPosOrder('store-a', checkout, merchant.userId);
  const [order, retried] = await Promise.all([submit(), submit()]);
  assert.equal(order.id, retried.id);
  assert.equal(order.order_source, 'POS');
  assert.equal(order.pickup_code, 'S-0001');
  assert.equal(order.status, 'PENDING_PAYMENT');
  assert.equal(order.payment_channel, 'CASH');
  assert.equal(order.payable_amount, 36.7);
  assert.equal(order.remark, '桌号 6');
  assert.equal(order.items[1].remark, '少冰');
  store.status = 'CLOSED';
  assert.equal((await submit()).id, order.id);
  await assert.rejects(orders.createPosOrder('store-a', { ...checkout, remark: '另一桌' }, merchant.userId), { status: 409 });
  assert.equal(records.size, 1);
  assert.deepEqual(events.filter(event => event !== 'code'), ['reserve', 'outbox', 'print']);
});
