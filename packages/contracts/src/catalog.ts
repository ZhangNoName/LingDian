export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'SOLD_OUT' | 'ARCHIVED';
export type ProductType = 'SINGLE' | 'PACKAGE';
export type SelectionScope = 'PRODUCT' | 'VARIANT';
export type SelectionGroupType = 'MODIFIER' | 'COMPONENT';
export type SelectionMode = 'SINGLE' | 'MULTIPLE';
export type SelectionOptionType = 'VALUE' | 'VARIANT';

export type CategoryContract = {
  id: string;
  store_id: string;
  name: string;
  sort_order: number;
  is_visible: boolean;
};

export type ProductSkuContract = {
  id: string;
  product_id: string;
  sku_name: string;
  price: number;
  stock_count: number;
  is_default: boolean;
  is_active: boolean;
};

export type SelectionOptionContract = {
  id: string;
  name: string;
  option_type: SelectionOptionType;
  price_delta: number;
  stock_delta: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
  referenced_sku_id: string | null;
  referenced_sku_name: string | null;
  referenced_product_id: string | null;
  referenced_product_name: string | null;
};

export type ProductSelectionGroupContract = {
  binding_id: string;
  scope: SelectionScope;
  target_variant_id: string | null;
  sort_order: number;
  is_enabled: boolean;
  group: {
    id: string;
    name: string;
    group_type: SelectionGroupType;
    selection_mode: SelectionMode;
    min_select: number;
    max_select: number;
    is_required: boolean;
    is_active: boolean;
    sort_order: number;
    description: string | null;
    options: SelectionOptionContract[];
  };
};

export type ProductRecordContract = {
  configuration_version?: number;
  id: string;
  store_id: string;
  category_id: string;
  category: string;
  name: string;
  description: string | null;
  image_url: string | null;
  type: ProductType;
  price: number;
  stock: number;
  status: ProductStatus;
  is_active: boolean;
  is_featured: boolean;
  skus: ProductSkuContract[];
  selection_groups: ProductSelectionGroupContract[];
};

export type ProductListItemContract = Omit<ProductRecordContract, 'selection_groups'> & {
  selection_group_count: number;
};

/** A binding for the current variant overrides a product binding for the same group. */
export function selectionGroupsForSku(product: Pick<ProductRecordContract, 'selection_groups'>, skuId?: string) {
  const enabled = product.selection_groups.filter(binding => binding.is_enabled && binding.group.is_active);
  const groups = new Map<string, ProductSelectionGroupContract['group']>();
  for (const { scope, group } of enabled) if (scope === 'PRODUCT') groups.set(group.id, group);
  for (const { scope, group, target_variant_id } of enabled) {
    if (scope === 'VARIANT' && target_variant_id === skuId) groups.set(group.id, group);
  }
  return [...groups.values()];
}

export function selectionLimits(group: ProductSelectionGroupContract['group']) {
  return {
    min: Math.max(group.is_required ? 1 : 0, group.min_select),
    max: group.selection_mode === 'SINGLE' ? Math.min(1, group.max_select) : group.max_select,
  };
}

export type ProductPageContract = {
  items: ProductListItemContract[];
  total: number;
  page: number;
  page_size: number;
};

export type ProductStatsContract = {
  total_count: number;
  active_count: number;
  package_count: number;
  sku_count: number;
  selection_group_count: number;
};

export type ProductSkuOptionContract = {
  value: string;
  label: string;
};

export type ProductInputContract = {
  category_id: string;
  name: string;
  description?: string;
  image_url?: string;
  price: number;
  stock?: number;
  is_featured?: boolean;
  status?: ProductStatus;
};

export type MenuContract = {
  paymentRequired?: boolean;
  storeSelectionEnabled?: boolean;
  store: {
    id: string;
    code?: string;
    name: string;
    status: string;
    businessHours?: string | null;
    dineInEnabled?: boolean;
    takeoutEnabled?: boolean;
    pickupEnabled?: boolean;
  };
  categories: Array<{
    id: string;
    name: string;
    sort_order: number;
    products: ProductRecordContract[];
  }>;
};

export type PublicMenuStore = Pick<MenuContract['store'], 'id' | 'name' | 'status' | 'businessHours'>;

export type ProductConfigVariantContract = {
  id?: string;
  sku_name: string;
  price: number;
  stock_count: number;
  is_default: boolean;
  is_active: boolean;
};

export type ProductConfigSelectionOptionContract = {
  id?: string;
  name: string;
  option_type: SelectionOptionType;
  price_delta: number;
  stock_delta: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
  referenced_sku_id?: string;
};

export type ProductConfigSelectionGroupContract = {
  id?: string;
  name: string;
  group_type: SelectionGroupType;
  selection_mode: SelectionMode;
  min_select: number;
  max_select: number;
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
  description: string;
  options: ProductConfigSelectionOptionContract[];
};

export type ProductConfigSelectionBindingContract = {
  id?: string;
  scope: SelectionScope;
  target_variant_id?: string;
  sort_order: number;
  is_enabled: boolean;
  group: ProductConfigSelectionGroupContract;
};

export type ProductConfigContract = {
  expected_version?: number;
  type: ProductType;
  variants: ProductConfigVariantContract[];
  selection_groups: ProductConfigSelectionBindingContract[];
};
