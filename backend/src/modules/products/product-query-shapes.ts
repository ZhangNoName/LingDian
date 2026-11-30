import { Prisma } from '@lingdian/db';

const REFERENCED_SKU_INCLUDE = {
  select: {
    id: true,
    skuName: true,
    product: { select: { id: true, name: true } },
  },
} as const;

const categorySelection = { select: { id: true, name: true, storeId: true } } as const;

export function productManagementInclude(storeIds: string[]) {
  const storeId = { in: storeIds };
  const selectionBindings = {
    where: { group: { storeId } },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: {
      group: {
        include: {
          options: {
            where: { OR: [{ referencedSkuId: null }, { referencedSku: { product: { storeId } } }] },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            include: { referencedSku: REFERENCED_SKU_INCLUDE },
          },
        },
      },
    },
  } satisfies Prisma.ProductSelectionGroupFindManyArgs;
  return {
    category: categorySelection,
    skus: {
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      include: { selectionBindings },
    },
    selectionBindings,
  } satisfies Prisma.ProductInclude;
}

export function productMenuInclude(storeId: string) {
  const selectionBindings = {
    where: { isEnabled: true, group: { storeId, isActive: true } },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: {
      group: {
        include: {
          options: {
            where: {
              isActive: true,
              OR: [
                { optionType: 'VALUE', OR: [{ referencedSkuId: null }, { referencedSku: { product: { storeId } } }] },
                { optionType: 'VARIANT', referencedSku: { isActive: true, product: { storeId, status: 'ACTIVE' } } },
              ],
            },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            include: { referencedSku: REFERENCED_SKU_INCLUDE },
          },
        },
      },
    },
  } satisfies Prisma.ProductSelectionGroupFindManyArgs;
  return {
    category: categorySelection,
    skus: {
      where: { isActive: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      include: { selectionBindings },
    },
    selectionBindings,
  } satisfies Prisma.ProductInclude;
}

export function productListSelect(storeIds: string[]) {
  const bindingCount = { select: { selectionBindings: { where: { isEnabled: true, group: { storeId: { in: storeIds } } } } } };
  return {
    configurationVersion: true,
    id: true,
    storeId: true,
    categoryId: true,
    name: true,
    description: true,
    imageUrl: true,
    type: true,
    status: true,
    price: true,
    stock: true,
    isFeatured: true,
    category: categorySelection,
    skus: {
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        productId: true,
        skuName: true,
        price: true,
        stockCount: true,
        isDefault: true,
        isActive: true,
        _count: bindingCount,
      },
    },
    _count: bindingCount,
  } satisfies Prisma.ProductSelect;
}
