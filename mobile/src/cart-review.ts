import { selectionGroupsForSku, selectionLimits, type MenuContract, type ProductRecordContract, type ProductSkuContract } from '@lingdian/contracts';
import type { CartLine, CartLineInput } from './cart-state';

export function menuPurchase(product: ProductRecordContract, image?: string): {
  available: boolean; price: number; quickAdd?: CartLineInput;
} {
  const variants = product.skus.filter((sku) => sku.is_active);
  const sku = variants.find((item) => item.is_default) ?? variants[0];
  const price = sku?.price ?? product.price;
  if (!sku || product.status !== 'ACTIVE') return { price, available: false };
  if (variants.length > 1 || selectionGroupsForSku(product, sku.id).length) return { price, available: true };
  const cents = Math.round(price * 100);
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 9_999_999_999) return { price, available: false };
  return {
    price, available: true,
    quickAdd: {
      storeId: product.store_id, productId: product.id, skuId: sku.id, variantName: sku.sku_name,
      productName: product.name, image, cents, quantity: 1, selections: [], options: [],
    },
  };
}

export type AvailableLine = { line: CartLine; cents: number; productName: string; variantName: string; options: string[] };
export type ReviewedLine = AvailableLine | { line: CartLine; issue: string; editableProductId?: string };

export function reviewCart(lines: CartLine[], menu: MenuContract): ReviewedLine[] {
  const products = new Set<string>();
  const variants = new Map<string, { product: ProductRecordContract; sku: ProductSkuContract }>();
  for (const category of menu.categories) {
    for (const product of category.products) {
      if (product.store_id !== menu.store.id || product.status !== 'ACTIVE') continue;
      for (const sku of product.skus) {
        if (!sku.is_active) continue;
        products.add(product.id);
        variants.set(sku.id, { product, sku });
      }
    }
  }
  return lines.map((line) => {
    if (line.storeId !== menu.store.id) return { line, issue: '该商品属于其他门店。' };
    const current = variants.get(line.skuId);
    if (!current) return line.productId && products.has(line.productId)
      ? { line, issue: '原规格已停售，请重新选择。', editableProductId: line.productId }
      : { line, issue: '商品或规格已停售。' };
    const { product, sku } = current;
    const invalid = (issue: string) => ({ line, issue, editableProductId: product.id });
    const groups = selectionGroupsForSku(product, sku.id);
    const selected = new Map<string, string[]>();
    for (const selection of line.selections) {
      const options = selected.get(selection.selectionGroupId) ?? [];
      options.push(selection.selectionOptionId);
      selected.set(selection.selectionGroupId, options);
    }
    let cents = Math.round(sku.price * 100);
    const options: string[] = [];
    for (const group of groups) {
      const ids = selected.get(group.id) ?? [];
      const { min: minimum, max: maximum } = selectionLimits(group);
      if (ids.length < minimum || ids.length > maximum) return invalid('选项要求已更新，请重新选择。');
      for (const id of ids) {
        const option = group.options.find((item) => item.id === id && item.is_active);
        if (!option) return invalid('所选选项已停售，请重新选择。');
        cents += Math.round(option.price_delta * 100);
        options.push(option.name);
      }
      selected.delete(group.id);
    }
    if (selected.size) return invalid('所选选项已变更，请重新选择。');
    if (!Number.isSafeInteger(cents) || cents < 0 || cents > 9_999_999_999) return invalid('当前规格价格不可用。');
    return { line, cents, productName: product.name, variantName: sku.sku_name, options };
  });
}
