import { afterEach, expect, test } from "vitest";
import type { ProductDetail, SelectedOption } from "@/types/menu";
import { addCartItem, clearCart, getCartSummary, refreshCartFromMenu, setCartQuantity } from "./cart";

const product: ProductDetail = {
  id: "product-1",
  categoryId: "category-1",
  skuId: "sku-1",
  name: "套餐",
  imageUrl: "/combo.png",
  price: 18.1,
  tags: [],
  hasSpec: true,
  optionGroups: [],
  comboImages: [],
};

const options: SelectedOption[] = [
  { groupId: "drink", optionId: "tea", name: "茶", priceDelta: 0.1 },
  { groupId: "snack", optionId: "chips", name: "薯条", priceDelta: 0.2 },
];

afterEach(() => clearCart());

test("merges the same option set regardless of selection order", () => {
  addCartItem(product, 1, options);
  const result = addCartItem(product, 2, [...options].reverse());

  expect(result.itemCount).toBe(3);
  expect(result.items).toHaveLength(1);
  expect(result.totalAmount).toBe(55.2);
});

test("does not expose mutable cart state to callers", () => {
  addCartItem(product, 1, options);
  const snapshot = getCartSummary();
  snapshot.items[0].quantity = 99;
  snapshot.items[0].selectedOptions[0].name = "篡改";
  snapshot.items.splice(0);

  const current = getCartSummary();
  expect(current.itemCount).toBe(1);
  expect(current.items[0].selectedOptions[0].name).toBe("茶");
});

test.each([0, -1, 1.5, Number.NaN])("rejects an invalid quantity: %s", (quantity) => {
  expect(() => addCartItem(product, quantity, options)).toThrow(/数量/);
});

test("a merged line respects the order limit and can be reduced or removed after a stock rejection", () => {
  const line = addCartItem(product, 99, options).items[0];
  expect(() => addCartItem(product, 1, options)).toThrow(/99/);
  expect(getCartSummary().itemCount).toBe(99);
  expect(setCartQuantity(line.id, 2).totalAmount).toBe(36.8);
  expect(setCartQuantity(line.id, 0).items).toEqual([]);
});

test("reprices the exact selected SKU and options before checkout", () => {
  const [selected] = options;
  addCartItem(product, 2, [selected]);
  const group = {
    id: selected.groupId, name: "饮品", required: true, selectionMode: "SINGLE" as const, min: 1, max: 1,
    options: [{ id: selected.optionId, name: selected.name, priceDelta: 0.3, isDefault: false }],
  };
  const refreshed = { ...product, skuId: "new-default", price: 99, variants: [
    { id: product.skuId, name: "原规格", price: 20.05, optionGroups: [group] },
  ] };
  const { cart, issues } = refreshCartFromMenu({ [product.id]: refreshed });
  expect(issues).toMatchObject([{ unavailable: false, message: "单价由 ¥18.20 更新为 ¥20.35。" }]);
  expect(cart.items[0]).toMatchObject({ skuId: product.skuId, unitPrice: 20.35, skuName: "原规格" });
  expect(cart.totalAmount).toBe(40.7);
  expect(setCartQuantity(cart.items[0].id, 3).totalAmount).toBe(61.05);
});

test("keeps discontinued selections visible for removal and never substitutes a default option", () => {
  const [selected] = options;
  const item = addCartItem(product, 1, [selected]).items[0];
  const { issues, cart } = refreshCartFromMenu({ [product.id]: { ...product, optionGroups: [{
    id: selected.groupId, name: "饮品", min: 1, max: 1, required: true, selectionMode: "SINGLE",
    options: [{ id: "new-default", name: "果汁", priceDelta: 1, isDefault: true }],
  }] } });
  expect(issues).toMatchObject([{ id: item.id, unavailable: true }]);
  expect(cart.items).toEqual([item]);
  expect(setCartQuantity(item.id, 0).itemCount).toBe(0);
});
