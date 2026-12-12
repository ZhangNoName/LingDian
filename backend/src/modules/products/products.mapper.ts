import type { ProductRecordContract, ProductSelectionGroupContract } from '@lingdian/contracts';
import type { Prisma } from '@lingdian/db';
import type { productManagementInclude } from './product-query-shapes';

type ProductRecord = Prisma.ProductGetPayload<{ include: ReturnType<typeof productManagementInclude> }>;

function mapSelectionBinding(
  binding: ProductRecord['selectionBindings'][number],
  skuId: string | null = null,
): ProductSelectionGroupContract {
  return {
    binding_id: binding.id,
    scope: binding.scope,
    target_variant_id: binding.variantId ?? skuId,
    sort_order: binding.sortOrder,
    is_enabled: binding.isEnabled,
    group: {
      id: binding.group.id,
      name: binding.group.name,
      group_type: binding.group.groupType,
      selection_mode: binding.group.selectionMode,
      min_select: binding.group.minSelect,
      max_select: binding.group.maxSelect,
      is_required: binding.group.isRequired,
      is_active: binding.group.isActive,
      sort_order: binding.group.sortOrder,
      description: binding.group.description,
      options: binding.group.options.map((option) => ({
        id: option.id,
        name: option.name,
        option_type: option.optionType,
        price_delta: Number(option.priceDelta),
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
  };
}

export function mapProductRecord(product: ProductRecord): ProductRecordContract {
  const productBindings = product.selectionBindings.map(binding => mapSelectionBinding(binding));
  const variantBindings = product.skus.flatMap(sku =>
    sku.selectionBindings.map(binding => mapSelectionBinding(binding, sku.id)),
  );

  return {
    id: product.id,
    configuration_version: product.configurationVersion ?? 0,
    store_id: product.storeId,
    name: product.name,
    description: product.description,
    image_url: product.imageUrl,
    type: product.type,
    price: Number(product.price),
    stock: product.stock,
    is_featured: product.isFeatured,
    is_active: product.status === 'ACTIVE',
    status: product.status,
    category: product.category?.storeId === product.storeId ? product.category.name : '',
    category_id: product.category?.storeId === product.storeId ? product.categoryId : '',
    skus: product.skus.map((sku) => ({
      id: sku.id,
      product_id: sku.productId,
      sku_name: sku.skuName,
      price: Number(sku.price),
      stock_count: sku.stockCount,
      is_default: sku.isDefault,
      is_active: sku.isActive,
    })),
    selection_groups: [...productBindings, ...variantBindings].sort(
      (left, right) => left.sort_order - right.sort_order,
    ),
  };
}
