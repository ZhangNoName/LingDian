import type { ProductRecordContract } from '@lingdian/contracts';

type ProductRecord = {
  configurationVersion?: number;
  id: string;
  storeId: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  type: string;
  status: string;
  price: number | { toString(): string };
  stock: number;
  isFeatured: boolean;
  categoryId: string;
  category: { id: string; name: string; storeId: string } | null;
  skus: Array<{
    id: string;
    productId: string;
    skuName: string;
    price: number | { toString(): string };
    stockCount: number;
    isDefault: boolean;
    isActive: boolean;
    selectionBindings: Array<{
      id: string;
      scope: string;
      sortOrder: number;
      isEnabled: boolean;
      variantId: string | null;
      group: ProductRecord['selectionBindings'][number]['group'];
    }>;
  }>;
  selectionBindings: Array<{
    id: string;
    scope: string;
    sortOrder: number;
    isEnabled: boolean;
    variantId: string | null;
    group: {
      id: string;
      name: string;
      groupType: string;
      selectionMode: string;
      minSelect: number;
      maxSelect: number;
      isRequired: boolean;
      isActive: boolean;
      sortOrder: number;
      description: string | null;
      options: Array<{
        id: string;
        name: string;
        optionType: string;
        priceDelta: number | { toString(): string };
        stockDelta: number;
        isDefault: boolean;
        isActive: boolean;
        sortOrder: number;
        referencedSkuId: string | null;
        referencedSku: null | {
          id: string;
          skuName: string;
          product: {
            id: string;
            name: string;
          };
        };
      }>;
    };
  }>;
};

function toNumber(value: number | { toString(): string }) {
  return Number(value);
}

export function mapProductRecord(product: ProductRecord): ProductRecordContract {
  const productBindings = product.selectionBindings.map((binding) => ({
    binding_id: binding.id,
    scope: binding.scope as ProductRecordContract['selection_groups'][number]['scope'],
    target_variant_id: binding.variantId,
    sort_order: binding.sortOrder,
    is_enabled: binding.isEnabled,
    group: {
      id: binding.group.id,
      name: binding.group.name,
      group_type: binding.group.groupType as ProductRecordContract['selection_groups'][number]['group']['group_type'],
      selection_mode: binding.group.selectionMode as ProductRecordContract['selection_groups'][number]['group']['selection_mode'],
      min_select: binding.group.minSelect,
      max_select: binding.group.maxSelect,
      is_required: binding.group.isRequired,
      is_active: binding.group.isActive,
      sort_order: binding.group.sortOrder,
      description: binding.group.description,
      options: binding.group.options.map((option) => ({
        id: option.id,
        name: option.name,
        option_type: option.optionType as ProductRecordContract['selection_groups'][number]['group']['options'][number]['option_type'],
        price_delta: toNumber(option.priceDelta),
        stock_delta: option.stockDelta,
        is_default: option.isDefault,
        is_active: option.isActive,
        sort_order: option.sortOrder,
        referenced_sku_id: option.referencedSkuId,
        referenced_sku_name: option.referencedSku?.skuName ?? null,
        referenced_product_id: option.referencedSku?.product.id ?? null,
        referenced_product_name: option.referencedSku?.product.name ?? null,
      })),
    },
  }));
  const variantBindings = product.skus.flatMap((sku) =>
    sku.selectionBindings.map((binding) => ({
      binding_id: binding.id,
      scope: binding.scope as ProductRecordContract['selection_groups'][number]['scope'],
      target_variant_id: binding.variantId ?? sku.id,
      sort_order: binding.sortOrder,
      is_enabled: binding.isEnabled,
      group: {
        id: binding.group.id,
        name: binding.group.name,
        group_type: binding.group.groupType as ProductRecordContract['selection_groups'][number]['group']['group_type'],
        selection_mode: binding.group.selectionMode as ProductRecordContract['selection_groups'][number]['group']['selection_mode'],
        min_select: binding.group.minSelect,
        max_select: binding.group.maxSelect,
        is_required: binding.group.isRequired,
        is_active: binding.group.isActive,
        sort_order: binding.group.sortOrder,
        description: binding.group.description,
        options: binding.group.options.map((option) => ({
          id: option.id,
          name: option.name,
          option_type: option.optionType as ProductRecordContract['selection_groups'][number]['group']['options'][number]['option_type'],
          price_delta: toNumber(option.priceDelta),
          stock_delta: option.stockDelta,
          is_default: option.isDefault,
          is_active: option.isActive,
          sort_order: option.sortOrder,
          referenced_sku_id: option.referencedSkuId,
          referenced_sku_name: option.referencedSku?.skuName ?? null,
          referenced_product_id: option.referencedSku?.product.id ?? null,
          referenced_product_name: option.referencedSku?.product.name ?? null,
        })),
      },
    })),
  );

  return {
    id: product.id,
    configuration_version: product.configurationVersion ?? 0,
    store_id: product.storeId,
    name: product.name,
    description: product.description,
    image_url: product.imageUrl,
    type: product.type as ProductRecordContract['type'],
    price: toNumber(product.price),
    stock: product.stock,
    is_featured: product.isFeatured,
    is_active: product.status === 'ACTIVE',
    status: product.status as ProductRecordContract['status'],
    category: product.category?.storeId === product.storeId ? product.category.name : '',
    category_id: product.category?.storeId === product.storeId ? product.categoryId : '',
    skus: product.skus.map((sku) => ({
      id: sku.id,
      product_id: sku.productId,
      sku_name: sku.skuName,
      price: toNumber(sku.price),
      stock_count: sku.stockCount,
      is_default: sku.isDefault,
      is_active: sku.isActive,
    })),
    selection_groups: [...productBindings, ...variantBindings].sort(
      (left, right) => left.sort_order - right.sort_order,
    ),
  };
}
