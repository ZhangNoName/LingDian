import { afterEach, assert, expect, test, vi } from "vitest";
import { fetchMenu, invalidateMenuCache } from "./catalog";
import { visibleSections } from "./menu-view-state";

const menu = {
  store: { id: "store-1", name: "零点店", status: "open", businessHours: "09:00-21:00" },
  categories: [{
    id: "category-1",
    name: "饮品",
    sort_order: 0,
    products: [{
      id: "product-1", store_id: "store-1", category_id: "category-1", category: "饮品",
      name: "拿铁", description: "热饮", image_url: null, type: "SINGLE", price: 18, stock: 10,
      status: "ACTIVE", is_active: true, is_featured: false,
      skus: [{ id: "sku-1", product_id: "product-1", sku_name: "默认", price: 18, stock_count: 10, is_default: true, is_active: true }],
      selection_groups: [],
    }],
  }],
};

afterEach(() => {
  invalidateMenuCache();
  vi.restoreAllMocks();
});

test("projects light menu rows and slices across non-empty categories without duplicating product details", async () => {
  const first = menu.categories[0];
  const product = first.products[0];
  const data = { ...menu, categories: [
    first,
    { ...first, id: "empty", products: [{ ...product, id: "unavailable", skus: [] }] },
    { ...first, id: "last", products: ["p2", "p3"].map(id => ({ ...product, id, category_id: "last" })) },
  ] };
  Object.assign(uni, { request(options: UniApp.RequestOptions) {
    options.success?.({ statusCode: 200, data: { code: 0, data } } as unknown as UniApp.RequestSuccessCallbackResult);
  } });
  const result = await fetchMenu();
  expect(result.categories.map(({ id, start, end }) => [id, start, end])).toEqual([["category-1", 0, 1], ["last", 1, 3]]);
  expect(visibleSections(result, 0)).toEqual([]);
  expect(visibleSections(result, 1)).toHaveLength(1);
  expect(visibleSections(result, 2)[1].products.map(item => item.id)).toEqual(["p2"]);
  expect(visibleSections(result, 12)[1].products.map(item => item.id)).toEqual(["p2", "p3"]);
  expect(result.products[0]).not.toHaveProperty("variants");
  expect(result.productDetails["product-1"].variants).toHaveLength(1);
});

test("coalesces concurrent menu requests and reuses the fresh menu cache", async () => {
  const request = vi.fn((options: UniApp.RequestOptions) => {
    options.success?.({ statusCode: 200, data: { code: 0, data: menu } } as unknown as UniApp.RequestSuccessCallbackResult);
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request });

  const [first, second] = await Promise.all([fetchMenu(), fetchMenu()]);
  const third = await fetchMenu();

  assert.equal(request.mock.calls.length, 1);
  assert.equal(first, second);
  assert.equal(second, third);
  assert.equal(first.products[0].name, "拿铁");
});

test("restores a recent menu after restart and shares the refresh request", async () => {
  const openedAt = 1_800_000_000_000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(openedAt);
  const updatedMenu = { ...menu, store: { ...menu.store, name: "更新后的门店" } };
  const request = vi.fn((options: UniApp.RequestOptions) => {
    const data = request.mock.calls.length === 1 ? menu : updatedMenu;
    options.success?.({ statusCode: 200, data: { code: 0, data } } as unknown as UniApp.RequestSuccessCallbackResult);
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request });
  await fetchMenu();

  vi.resetModules();
  const restarted = await import("./catalog");
  assert.equal(restarted.peekMenu()?.store.name, menu.store.name);
  assert.equal(request.mock.calls.length, 1);
  const [preloaded, page, product] = await Promise.all([
    restarted.fetchMenu(),
    restarted.fetchMenu(),
    restarted.getProductDetail("product-1"),
  ]);
  assert.equal(preloaded, page);
  assert.equal(page.store.name, "更新后的门店");
  assert.equal(product, page.productDetails["product-1"]);
  assert.equal(request.mock.calls.length, 2);

  clock.mockReturnValue(openedAt + 16 * 60 * 1000);
  vi.resetModules();
  const expired = await import("./catalog");
  assert.equal(expired.peekMenu(), null);
});

test("force refresh bypasses a fresh menu cache", async () => {
  const request = vi.fn((options: UniApp.RequestOptions) => {
    options.success?.({ statusCode: 200, data: { code: 0, data: menu } } as unknown as UniApp.RequestSuccessCallbackResult);
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request });

  await fetchMenu();
  await fetchMenu({ force: true });

  assert.equal(request.mock.calls.length, 2);
});

test("a failed forced refresh cannot confirm checkout using a cached open store", async () => {
  const request = vi.fn((options: UniApp.RequestOptions) => {
    if (request.mock.calls.length === 1) {
      options.success?.({ statusCode: 200, data: { code: 0, data: menu } } as unknown as UniApp.RequestSuccessCallbackResult);
    } else {
      options.fail?.({ errMsg: "request:fail timeout" });
    }
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request });

  await fetchMenu();
  await expect(fetchMenu({ force: true })).rejects.toThrow();
});

test("maps store fulfilment flags instead of advertising unavailable modes", async () => {
  const request = vi.fn((options: UniApp.RequestOptions) => {
    options.success?.({
      statusCode: 200,
      data: {
        code: 0,
        data: {
          ...menu,
          store: {
            ...menu.store,
            dineInEnabled: false,
            pickupEnabled: true,
            takeoutEnabled: true,
          },
        },
      },
    } as unknown as UniApp.RequestSuccessCallbackResult);
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request });

  const result = await fetchMenu();

  assert.deepEqual(result.store.supportModes, ["takeaway", "delivery"]);
});

test("exposes only product and selected-variant option groups", async () => {
  const product = menu.categories[0].products[0];
  const group = (id: string) => ({
    binding_id: `binding-${id}`,
    scope: "PRODUCT" as const,
    target_variant_id: null,
    sort_order: 0,
    is_enabled: true,
    group: {
      id,
      name: id,
      group_type: "MODIFIER" as const,
      selection_mode: "SINGLE" as const,
      min_select: 0,
      max_select: 1,
      is_required: false,
      is_active: true,
      sort_order: 0,
      description: null,
      options: [],
    },
  });
  const currentVariant = { ...group("current"), scope: "VARIANT" as const, target_variant_id: "sku-1" };
  const otherVariant = { ...group("other"), scope: "VARIANT" as const, target_variant_id: "sku-2" };
  const disabled = { ...group("disabled"), is_enabled: false };
  const request = vi.fn((options: UniApp.RequestOptions) => {
    options.success?.({
      statusCode: 200,
      data: {
        code: 0,
        data: {
          ...menu,
          categories: [{
            ...menu.categories[0],
            products: [{
              ...product,
              skus: [
                ...product.skus,
                { ...product.skus[0], id: "sku-2", is_default: false },
              ],
              selection_groups: [group("product"), currentVariant, otherVariant, disabled],
            }],
          }],
        },
      },
    } as unknown as UniApp.RequestSuccessCallbackResult);
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request });

  const result = await fetchMenu();

  assert.deepEqual(result.productDetails["product-1"].optionGroups.map((item) => item.id), ["product", "current"]);
  assert.deepEqual(
    result.productDetails["product-1"].variants?.find((variant) => variant.id === "sku-2")?.optionGroups.map((item) => item.id),
    ["product", "other"],
  );
});

test("does not let an older request overwrite a newer forced refresh", async () => {
  const successes: Array<NonNullable<UniApp.RequestOptions["success"]>> = [];
  const request = vi.fn((options: UniApp.RequestOptions) => {
    if (options.success) successes.push(options.success);
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request });

  const olderRequest = fetchMenu();
  const newerRequest = fetchMenu({ force: true });
  successes[1]({
    statusCode: 200,
    data: { code: 0, data: { ...menu, store: { ...menu.store, name: "新菜单" } } },
  } as unknown as UniApp.RequestSuccessCallbackResult);
  assert.equal((await newerRequest).store.name, "新菜单");

  successes[0]({
    statusCode: 200,
    data: { code: 0, data: { ...menu, store: { ...menu.store, name: "旧菜单" } } },
  } as unknown as UniApp.RequestSuccessCallbackResult);
  assert.equal((await olderRequest).store.name, "旧菜单");

  assert.equal((await fetchMenu()).store.name, "新菜单");
  assert.equal(request.mock.calls.length, 2);
});

test("refreshes expired product details and preserves the real description alongside a legacy notice", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
  const request = vi.fn((options: UniApp.RequestOptions) => {
    const product = menu.categories[0].products[0];
    const description = request.mock.calls.length === 1 ? product.description : "含乳制品。商品图片为AI生成示意图，餐品以实际出品为准。";
    const data = { ...menu, categories: [{ ...menu.categories[0], products: [{ ...product, description }] }] };
    options.success?.({ statusCode: 200, data: { code: 0, data } } as unknown as UniApp.RequestSuccessCallbackResult);
  });
  Object.assign(uni, { request });

  const { getProductDetail, invalidateMenuCache: clearCache } = await import("./catalog");
  clearCache();
  expect((await getProductDetail("product-1"))?.description).toBe("热饮");
  clock.mockReturnValue(1_800_000_060_001);
  expect((await getProductDetail("product-1"))?.description).toBe("含乳制品。");
  expect(request).toHaveBeenCalledTimes(2);
  clearCache();
});
