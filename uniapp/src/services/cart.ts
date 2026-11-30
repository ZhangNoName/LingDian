import type { CartItem, CartSummary } from "@/types/cart";
import type { ProductDetail, SelectedOption } from "@/types/menu";
import { validateProductSelections, type ProductSelectionState } from "./product-selection";

export const MAX_LINE_QUANTITY = 99;
const MAX_CART_LINES = 100;
const cartItems: CartItem[] = [];

export function cartLineId(productId: string, skuId: string | null, selectedOptions: readonly { groupId: string | null; optionId: string | null }[]): string {
  const optionKey = JSON.stringify(
    selectedOptions
      .map((option) => [option.groupId, option.optionId])
      .sort(([leftGroup, leftOption], [rightGroup, rightOption]) =>
        (leftGroup ?? "").localeCompare(rightGroup ?? "") || (leftOption ?? "").localeCompare(rightOption ?? ""),
      ),
  );
  return `${productId}:${skuId}:${optionKey}`;
}

function cloneItem(item: CartItem): CartItem {
  return {
    ...item,
    selectedOptions: item.selectedOptions.map((option) => ({ ...option })),
  };
}

export function addCartItem(
  product: ProductDetail,
  quantity: number,
  selectedOptions: SelectedOption[],
): CartSummary {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error("商品数量必须是大于 0 的整数");
  }
  if (!product.skuId) {
    throw new Error("商品规格不可用");
  }

  const id = cartLineId(product.id, product.skuId, selectedOptions);
  const existing = cartItems.find((item) => item.id === id);

  if ((existing?.quantity ?? 0) + quantity > MAX_LINE_QUANTITY) {
    throw new Error(`每种规格最多购买 ${MAX_LINE_QUANTITY} 份`);
  }
  if (existing) {
    existing.quantity += quantity;
    return getCartSummary();
  }

  if (cartItems.length >= MAX_CART_LINES) throw new Error(`每单最多选择 ${MAX_CART_LINES} 种规格`);

  const unitPrice = Math.round(
    (product.price + selectedOptions.reduce((sum, option) => sum + (option.priceDelta ?? 0), 0)) * 100,
  ) / 100;
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    throw new Error("商品价格无效");
  }

  cartItems.push({
    id,
    productId: product.id,
    skuId: product.skuId,
    ...(product.skuName ? { skuName: product.skuName } : {}),
    productName: product.name,
    imageUrl: product.imageUrl,
    quantity,
    unitPrice,
    selectedOptions: selectedOptions.map((option) => ({ ...option })),
  });

  return getCartSummary();
}

export type CartReviewIssue = {
  id: string;
  name: string;
  message: string;
  unavailable: boolean;
};

function currentSelection(item: CartItem, product?: ProductDetail) {
  if (!product) return;
  const variant = product.variants?.find((variant) => variant.id === item.skuId);
  if (!variant && item.skuId !== product.skuId) return;
  const groups = variant?.optionGroups ?? product.optionGroups;
  const ids: ProductSelectionState = {};
  const options: SelectedOption[] = [];
  for (const selected of item.selectedOptions) {
    const group = groups.find((group) => group.id === selected.groupId);
    const option = group?.options.find((option) => option.id === selected.optionId);
    if (!group || !option) return;
    (ids[group.id] ??= []).push(option.id);
    options.push({ groupId: group.id, optionId: option.id, name: option.name, priceDelta: option.priceDelta, imageUrl: option.imageUrl });
  }
  if (validateProductSelections(groups, ids)) return;
  const cents = options.reduce((sum, option) => sum + Math.round((option.priceDelta ?? 0) * 100),
    Math.round((variant?.price ?? product.price) * 100));
  if (!Number.isSafeInteger(cents) || cents < 0) return;
  return { productName: product.name, skuName: variant?.name ?? product.skuName, imageUrl: product.imageUrl,
    unitPrice: cents / 100, selectedOptions: options };
}

export function refreshCartFromMenu(products: Record<string, ProductDetail>) {
  const issues: CartReviewIssue[] = [];
  for (const item of cartItems) {
    const selection = currentSelection(item, products[item.productId]);
    const name = [item.productName, item.skuName, ...item.selectedOptions.map(option => option.name)].filter(Boolean).join(" · ");
    if (!selection) {
      issues.push({ id: item.id, name, message: "此规格或选项已不可用，请移除后重新选择。", unavailable: true });
      continue;
    }
    if (selection.unitPrice !== item.unitPrice) {
      issues.push({ id: item.id, name, message: `单价由 ¥${item.unitPrice.toFixed(2)} 更新为 ¥${selection.unitPrice.toFixed(2)}。`, unavailable: false });
    }
    Object.assign(item, selection);
  }
  return { cart: getCartSummary(), issues };
}

export function setCartQuantity(id: string, quantity: number): CartSummary {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_LINE_QUANTITY) {
    throw new Error("商品数量无效");
  }
  const index = cartItems.findIndex((item) => item.id === id);
  if (index >= 0) {
    if (quantity === 0) cartItems.splice(index, 1);
    else cartItems[index].quantity = quantity;
  }
  return getCartSummary();
}

export function removeOrderedItems(items: readonly Pick<CartItem, "id" | "quantity">[]): void {
  for (const item of items) {
    const index = cartItems.findIndex((current) => current.id === item.id);
    if (index < 0) continue;
    cartItems[index].quantity -= item.quantity;
    if (cartItems[index].quantity <= 0) cartItems.splice(index, 1);
  }
}

export function clearCart(): void {
  cartItems.splice(0, cartItems.length);
}

export function getCartSummary(): CartSummary {
  const totalAmount = cartItems.reduce(
    (sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity,
    0,
  ) / 100;
  return {
    itemCount: cartItems.reduce((sum, item) => sum + item.quantity, 0),
    totalAmount,
    discountAmount: 0,
    items: cartItems.map(cloneItem),
  };
}
