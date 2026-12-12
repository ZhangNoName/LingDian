import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { ProductStatus, SelectionMode, SelectionOptionType } from '@lingdian/db';
import { ProductsService } from './products.service';
import { ProductConfigurationService } from './product-configuration.service';
import {
  productManagementInclude,
  productMenuInclude,
} from './product-query-shapes';

const primaryStoreId = 'store-1';

function createStoreContext() {
  const resolveStoreIds = (requestedStoreIds?: readonly string[]) => {
    if (requestedStoreIds === undefined) return [primaryStoreId];
    const normalized = [...new Set(requestedStoreIds.map((storeId) => storeId.trim()).filter(Boolean))];
    if (normalized.length !== 1 || normalized[0] !== primaryStoreId) {
      throw new ForbiddenException('Store access is outside the configured store');
    }
    return [primaryStoreId];
  };

  return {
    mode: 'single' as const,
    primaryStoreId: () => primaryStoreId,
    resolveRequestedStoreId: (requestedStoreId?: string) => {
      if (requestedStoreId === undefined || requestedStoreId.trim() === primaryStoreId) {
        return primaryStoreId;
      }
      throw new ForbiddenException('Store access is outside the configured store');
    },
    resolveStoreIds,
    resolveCurrentStore: async () => ({
      id: primaryStoreId,
      code: 'store-primary',
      name: '主门店',
      status: 'OPEN',
      businessHours: null,
      dineInEnabled: true,
      takeoutEnabled: true,
      pickupEnabled: true,
    }),
    assertReady: async () => undefined,
  };
}

function createProductsService(prisma: any, stores: any = createStoreContext()) {
  return new ProductsService(prisma, stores, new ProductConfigurationService(prisma));
}

const productRecord = {
  id: 'product-1',
  storeId: 'store-1',
  name: '拿铁',
  description: '热饮',
  type: 'SINGLE',
  status: 'DRAFT',
  categoryId: 'category-1',
  category: { id: 'category-1', name: '饮品', storeId: 'store-1' },
  imageUrl: '/uploads/products/latte.jpg',
  price: 18,
  stock: 0,
  isFeatured: false,
  skus: [
    {
      id: 'sku-1',
      productId: 'product-1',
      skuName: '默认',
      price: 18,
      stockCount: 0,
      isDefault: true,
      isActive: true,
      selectionBindings: [],
    },
  ],
  selectionBindings: [],
};

test('createProduct creates a product with one default sku', async () => {
  const calls: Array<{ model: string; data: unknown }> = [];
  const prisma = {
    store: {
      findFirst: async () => ({ id: 'store-1' }),
    },
    category: {
      findUnique: async () => ({ id: 'category-1', storeId: 'store-1' }),
    },
    product: {
      create: async ({ data }: { data: unknown }) => {
        calls.push({ model: 'product', data });
        return productRecord;
      },
    },
  };
  const service = createProductsService(prisma as never, createStoreContext() as never);

  const result = await service.createProduct({
    category_id: 'category-1',
    name: '拿铁',
    description: '热饮',
    image_url: '/uploads/products/latte.jpg',
    price: 18,
    stock: 0,
  });

  assert.equal(result.id, 'product-1');
  assert.equal(result.price, 18);
  assert.equal(result.skus[0].sku_name, '默认');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].data, {
    storeId: 'store-1',
    categoryId: 'category-1',
    name: '拿铁',
    description: '热饮',
    imageUrl: '/uploads/products/latte.jpg',
    type: 'SINGLE',
    price: 18,
    stock: 0,
    status: ProductStatus.DRAFT,
    isFeatured: false,
    skus: {
      create: {
        skuName: '默认',
        price: 18,
        stockCount: 0,
        isDefault: true,
        isActive: true,
      },
    },
  });
});

test('selection options may reference another SKU from the same store', async () => {
  const created: any[] = [];
  const tx = {
    selectionOption: {
      findMany: async () => [],
      create: async ({ data }: any) => {
        const option = { id: 'option-1', ...data };
        created.push(option);
        return option;
      },
      updateMany: async () => ({ count: 0 }),
    },
    productSKU: {
      findMany: async ({ where }: any) => {
        assert.deepEqual(where, {
          id: { in: ['external-sku'] },
          product: { storeId: 'store-1' },
        });
        return [{ id: 'external-sku' }];
      },
    },
  };
  const configuration = new ProductConfigurationService({} as never);

  await (configuration as any).syncSelectionOptions(
    tx,
    'store-1',
    'group-1',
    [{ name: '套餐配餐', option_type: SelectionOptionType.VARIANT, referenced_sku_id: 'external-sku' }],
    new Map(),
  );

  assert.equal(created[0].referencedSkuId, 'external-sku');
});

test('selection options reject a referenced SKU outside the store', async () => {
  const configuration = new ProductConfigurationService({} as never);
  const tx = {
    selectionOption: { findMany: async () => [] },
    productSKU: { findMany: async () => [] },
  };

  await assert.rejects(
    () => (configuration as any).syncSelectionOptions(
      tx,
      'store-1',
      'group-1',
      [{ name: '越权配餐', option_type: SelectionOptionType.VARIANT, referenced_sku_id: 'foreign-sku' }],
      new Map(),
    ),
    /不属于当前门店/,
  );
});

test('selection configuration rejects impossible selection rules before writing', () => {
  const configuration = new ProductConfigurationService({} as never);
  const base = {
    variants: [{ sku_name: '默认', price: 18, stock_count: 0 }],
    selection_groups: [{
      scope: 'PRODUCT',
      group: {
        name: '温度', group_type: 'MODIFIER', selection_mode: SelectionMode.SINGLE,
        min_select: 2, max_select: 1, options: [{ name: '热', option_type: SelectionOptionType.VALUE }],
      },
    }],
  };

  assert.throws(
    () => (configuration as any).validateSelectionConfiguration(base),
    /最少选择数不能大于最多选择数/,
  );

  assert.throws(
    () => (configuration as any).validateSelectionConfiguration({
      variants: base.variants,
      selection_groups: [{
        scope: 'PRODUCT',
        group: {
          name: '加料', group_type: 'MODIFIER', selection_mode: SelectionMode.MULTIPLE,
          min_select: 2, max_select: 3,
          options: [
            { name: '珍珠', option_type: SelectionOptionType.VALUE, is_active: true },
            { name: '椰果', option_type: SelectionOptionType.VALUE, is_active: false },
          ],
        },
      }],
    }),
    /没有足够的可选项/,
  );
});

test('management details retain disabled bindings and options while the public menu filters them', () => {
  const management = productManagementInclude([primaryStoreId]);
  const managementSkuBindings = management.skus.include.selectionBindings;
  const managementProductBindings = management.selectionBindings;
  const menu = productMenuInclude(primaryStoreId);
  const menuSkuBindings = menu.skus.include.selectionBindings;
  const menuProductBindings = menu.selectionBindings;

  for (const bindings of [managementSkuBindings, managementProductBindings]) {
    const storeId = { in: [primaryStoreId] };
    assert.deepEqual(bindings.where, { group: { storeId } });
    assert.deepEqual(bindings.include.group.include.options.where, {
      OR: [{ referencedSkuId: null }, { referencedSku: { product: { storeId } } }],
    });
  }
  assert.deepEqual(menu.skus.where, { isActive: true });
  assert.deepEqual(menuSkuBindings.where, { isEnabled: true, group: { storeId: primaryStoreId, isActive: true } });
  const available = {
    isActive: true,
    OR: [
      { optionType: 'VALUE', OR: [{ referencedSkuId: null }, { referencedSku: { product: { storeId: primaryStoreId } } }] },
      { optionType: 'VARIANT', referencedSku: { isActive: true, product: { storeId: primaryStoreId, status: 'ACTIVE' } } },
    ],
  };
  assert.deepEqual(menuSkuBindings.include.group.include.options.where, available);
  assert.deepEqual(menuProductBindings.include.group.include.options.where, available);
  assert.deepEqual(menuProductBindings.where, { isEnabled: true, group: { storeId: primaryStoreId, isActive: true } });
});

test('menu maps product and SKU groups consistently while preserving target and sort order', async () => {
  const option = {
    id: 'option', name: '牛奶', optionType: 'VARIANT', priceDelta: '1.20',
    referencedSkuId: 'milk', referencedSku: { id: 'milk', skuName: '份', product: { id: 'p', name: '牛奶' } },
  };
  const binding = {
    id: 'shared', scope: 'PRODUCT', variantId: null, isEnabled: true, sortOrder: 2,
    group: { id: 'g', name: '加料', options: [option] },
  };
  const product = {
    ...productRecord, status: 'ACTIVE', selectionBindings: [binding],
    skus: [{ ...productRecord.skus[0], selectionBindings: [{ ...binding, id: 'sku', scope: 'VARIANT', sortOrder: 1 }] }],
  };
  const service = createProductsService({
    category: { findMany: async () => [{ ...productRecord.category, products: [product] }] },
  });
  const menu = await service.getCurrentMenu(primaryStoreId);
  const groups = menu.categories[0].products[0].selection_groups;
  assert.deepEqual(groups.map(row => [row.scope, row.target_variant_id]), [['VARIANT', 'sku-1'], ['PRODUCT', null]]);
  assert.deepEqual(groups[0].group, groups[1].group);
  assert.equal(groups[0].group.options[0].price_delta, 1.2);
  assert.equal(groups[0].group.options[0].referenced_product_name, '牛奶');
});

test('a newly created variant explicitly marked default remains the default', async () => {
  let createdCount = 0;
  let selectedDefaultId: string | undefined;
  const tx = {
    productSKU: {
      findMany: async () => [],
      create: async ({ data }: any) => ({ id: `sku-${++createdCount}`, ...data }),
      updateMany: async () => ({ count: 0 }),
      update: async ({ where }: any) => {
        selectedDefaultId = where.id;
        return { id: where.id };
      },
    },
  };
  const configuration = new ProductConfigurationService({} as never);

  await (configuration as any).syncVariants(tx, 'product-1', {
    variants: [
      { sku_name: '小杯', price: 12, stock_count: 10 },
      { sku_name: '大杯', price: 16, stock_count: 8, is_default: true },
    ],
  });

  assert.equal(selectedDefaultId, 'sku-2');
});

test('editing an old foreign group binding creates a local group and leaves the original group alone', async () => {
  let savedBinding: any;
  const tx = {
    productSelectionGroup: {
      findMany: async () => [{ id: 'binding', groupId: 'foreign-group', group: { storeId: 'other-store' } }],
      update: async ({ data }: any) => { savedBinding = data; return { id: 'binding' }; },
    },
    selectionGroup: {
      create: async ({ data }: any) => {
        assert.equal(data.storeId, 'store-1');
        return { id: 'local-group' };
      },
      update: async () => assert.fail('a foreign group must never be edited'),
    },
    selectionOption: { findMany: async () => [], updateMany: async () => ({ count: 0 }) },
  };
  const configuration = new ProductConfigurationService({} as never);
  await (configuration as any).syncSelectionBindings(tx, 'store-1', 'product-1', {
    selection_groups: [{ id: 'binding', scope: 'PRODUCT', group: { id: 'foreign-group', name: '口味', options: [] } }],
  }, new Map());
  assert.equal(savedBinding.groupId, 'local-group');
});

test('product list is paginated and returns lightweight rows without nested option payloads', async () => {
  let findQuery: any;
  let countWhere: any;
  const prisma = {
    product: {
      findMany: async (query: any) => {
        findQuery = query;
        return [{
          id: 'product-1', storeId: 'store-1', categoryId: 'category-1', name: '拿铁', description: '热饮',
          imageUrl: null, type: 'SINGLE', status: 'ACTIVE', price: 18, stock: 10, isFeatured: false,
          category: { name: '饮品', storeId: 'other-store' }, _count: { selectionBindings: 1 },
          skus: [{
            id: 'sku-1', productId: 'product-1', skuName: '默认', price: 18, stockCount: 10,
            isDefault: true, isActive: true, _count: { selectionBindings: 2 },
          }],
        }];
      },
      count: async ({ where }: any) => { countWhere = where; return 31; },
    },
  };
  const service = createProductsService(prisma as never, createStoreContext() as never);

  const result = await service.getProducts(
    { page: 2, pageSize: 20, keyword: '拿铁', type: 'SINGLE' } as any,
    ['store-1'],
  );

  assert.equal(findQuery.skip, 20);
  assert.equal(findQuery.take, 20);
  assert.deepEqual(findQuery.where, countWhere);
  assert.deepEqual(findQuery.where.storeId, { in: ['store-1'] });
  assert.equal(findQuery.select.selectionBindings, undefined);
  assert.equal(result.total, 31);
  assert.equal(result.items[0].selection_group_count, 3);
  assert.equal(result.items[0].category, '');
  assert.equal(result.items[0].category_id, '');
  assert.equal('selection_groups' in result.items[0], false);
});

test('product stats and SKU reference options stay scoped to merchant stores', async () => {
  const countCalls: any[] = [];
  let skuListWhere: any;
  const prisma = {
    product: {
      groupBy: async (query: any) => {
        countCalls.push(['product', query]);
        return [
          { status: 'ACTIVE', type: 'SINGLE', _count: { _all: 3 } },
          { status: 'DRAFT', type: 'PACKAGE', _count: { _all: 2 } },
        ];
      },
    },
    productSKU: {
      count: async (query: any) => { countCalls.push(['sku', query]); return 8; },
      findMany: async ({ where }: any) => {
        skuListWhere = where;
        return [{ id: 'sku-1', skuName: '默认', product: { name: '拿铁' } }];
      },
    },
    productSelectionGroup: {
      count: async (query: any) => { countCalls.push(['binding', query]); return 5; },
    },
  };
  const service = createProductsService(prisma as never, createStoreContext() as never);

  const [stats, options] = await Promise.all([
    service.getProductStats(['store-1']),
    service.getProductSkuOptions(['store-1']),
  ]);

  assert.equal(stats.sku_count, 8);
  assert.equal(stats.selection_group_count, 5);
  assert.equal(stats.total_count, 5);
  assert.equal(stats.active_count, 3);
  assert.equal(stats.package_count, 2);
  assert.deepEqual(skuListWhere, { product: { storeId: { in: ['store-1'] } } });
  assert.deepEqual(options, [{ value: 'sku-1', label: '拿铁 / 默认' }]);
  assert.ok(countCalls.every(([, query]) => JSON.stringify(query).includes('store-1')));
});

test('product stats reuse a short-lived store-scoped cache', async () => {
  let groupQueries = 0;
  const prisma = {
    product: { groupBy: async () => { groupQueries += 1; return []; } },
    productSKU: { count: async () => 0 },
    productSelectionGroup: { count: async () => 0 },
  };
  const service = createProductsService(prisma as never, createStoreContext() as never);

  const first = await service.getProductStats(['store-1']);
  const second = await service.getProductStats(['store-1']);

  assert.equal(groupQueries, 1);
  assert.equal(first, second);
});

test('admin product queries default to the configured primary store', async () => {
  let listWhere: any;
  let countWhere: any;
  const prisma = {
    product: {
      findMany: async ({ where }: any) => {
        listWhere = where;
        return [];
      },
      count: async ({ where }: any) => {
        countWhere = where;
        return 0;
      },
    },
  };
  const service = createProductsService(prisma as never, createStoreContext() as never);

  await service.getProducts();

  assert.deepEqual(listWhere.storeId, { in: [primaryStoreId] });
  assert.deepEqual(countWhere.storeId, { in: [primaryStoreId] });
});

test('product queries reject a store scope outside the configured primary store', async () => {
  let queried = false;
  const prisma = {
    product: {
      findMany: async () => {
        queried = true;
        return [];
      },
      count: async () => {
        queried = true;
        return 0;
      },
    },
  };
  const service = createProductsService(prisma as never, createStoreContext() as never);

  await assert.rejects(
    () => service.getProducts(undefined, ['store-other']),
    /outside the configured store/,
  );
  assert.equal(queried, false);
});
