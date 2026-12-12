import { randomUUID } from 'node:crypto';

export class PosError extends Error {}

function apiBase(value = 'http://127.0.0.1:9000/api') {
  const url = URL.parse(value);
  const local = url?.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
  if (!url || (!local && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) {
    throw new PosError('LINGDIAN_API_BASE 必须是 HTTPS 或本机 HTTP 的 API 根地址。');
  }
  return url.href.replace(/\/+$/, '');
}

function apiFailure(status, code) {
  if (status === 401 || code === 1003) return '商家登录已失效，请更新访问令牌。';
  if (status === 403 || code === 1004) return '当前商家无此门店的操作权限。';
  if (status === 404 || code === 2002) return '未找到对应的门店、商品或订单。';
  if (status === 409 || code === 2003) return '价格、库存或请求编号冲突，请核对原订单和报价。';
  if (status === 400 || code === 1001 || code === 2001) return '请核对营业状态、用餐方式、商品规格、选项和数量。';
  return '商家服务请求失败，请检查配置和服务状态。';
}

export function createPosClient(env) {
  const base = apiBase(env.LINGDIAN_API_BASE);
  const token = env.LINGDIAN_MERCHANT_TOKEN?.trim();
  const storeId = env.LINGDIAN_STORE_ID?.trim();
  if (!token || !storeId) throw new PosError('请设置 LINGDIAN_MERCHANT_TOKEN 和 LINGDIAN_STORE_ID。');

  async function request(path, body) {
    try {
      const response = await fetch(base + '/merchant/' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + token,
          'X-Store-Id': storeId,
          Accept: 'application/json',
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
      });
      const payload = await response.json().catch(() => null);
      // Do not return raw upstream errors or customer records to a tool host.
      if (!response.ok || (payload?.code != null && payload.code !== 0)) {
        throw new PosError(apiFailure(response.status, payload?.code));
      }
      const result = payload?.code === 0 ? payload.data : payload;
      if (!result || typeof result !== 'object') throw new PosError('无法读取商家 API 响应。');
      return result;
    } catch (error) {
      if (error instanceof PosError) throw error;
      throw new PosError('无法连接商家 API。');
    }
  }

  return {
    async menu(filters) {
      const menu = await request('pos/menu');
      if (menu.store?.id !== storeId) throw new PosError('菜单门店与配置不一致。');
      return menuPage(menu, filters);
    },
    async quote({ orderType, items, remark }) {
      const quote = await request('pos/quote', { orderType, items });
      if (quote.items?.length !== items.length || !Number.isSafeInteger(quote.payableCents)) {
        throw new PosError('服务端报价不完整。');
      }
      const lines = quote.items.map(({ skuId, productName, skuName, quantity, unitCents, subtotalCents }, i) => {
        if (skuId !== items[i].skuId || quantity !== items[i].quantity || !Number.isSafeInteger(unitCents)
          || unitCents < 0 || subtotalCents !== unitCents * quantity) {
          throw new PosError('报价与点单明细不符。');
        }
        return { skuId, productName, skuName, quantity, unitCents, subtotalCents };
      });
      if (lines.reduce((sum, row) => sum + row.subtotalCents, 0) !== quote.payableCents) {
        throw new PosError('报价合计与明细不符。');
      }
      return {
        items: lines,
        payableCents: quote.payableCents,
        draft: {
          storeId, clientRequestId: randomUUID(), orderType, remark,
          expectedPayableCents: quote.payableCents,
          items: items.map((item, i) => ({ ...item, expectedUnitCents: lines[i].unitCents })),
        },
      };
    },
    async order({ orderId }) {
      return orderView(await request('orders/' + encodeURIComponent(orderId)), storeId);
    },
    async submit({ draft, confirm }) {
      if (!confirm || draft.storeId !== storeId) throw new PosError('请确认当前门店和报价后再下单。');
      const { storeId: _, ...order } = draft;
      try {
        return orderView(await request('pos/orders', order), storeId);
      } catch (error) {
        const message = error instanceof PosError ? error.message : '无法验证订单结果。';
        throw new PosError(message + ' 若结果未知，请先核对订单，重试须沿用同一份 draft。');
      }
    },
  };
}

function cents(value) {
  if (!Number.isFinite(value)) throw new PosError('无法读取金额。');
  return Math.round(value * 100);
}

function menuPage({ store, categories }, { keyword = '', page = 1, pageSize = 10 }) {
  const matches = [];
  const search = keyword.toLowerCase();
  for (const category of categories) {
    for (const product of category.products) {
      if (!search || [category.name, product.name, ...product.skus.map(s => s.sku_name)]
        .some(text => text.toLowerCase().includes(search))) {
        matches.push({ category: category.name, product });
      }
    }
  }
  const offset = (page - 1) * pageSize;
  const items = matches.slice(offset, offset + pageSize).map(({ category, product }) => ({
    category, name: product.name,
    skus: product.skus.filter(s => s.is_active).map(s => ({
      skuId: s.id, name: s.sku_name, priceCents: cents(s.price), isDefault: s.is_default,
    })),
    groups: product.selection_groups.filter(b => b.is_enabled && b.group.is_active).map(({ group, target_variant_id }) => ({
      selectionGroupId: group.id, name: group.name, targetSkuId: target_variant_id,
      min: Math.max(group.min_select, Number(group.is_required)),
      max: group.selection_mode === 'SINGLE' ? Math.min(1, group.max_select) : group.max_select,
      options: group.options.filter(o => o.is_active).map(o => ({
        selectionOptionId: o.id, name: o.name, deltaCents: cents(o.price_delta), isDefault: o.is_default,
      })),
    })),
  }));
  const { id, name, status, dineInEnabled, pickupEnabled } = store;
  return { store: { id, name, status, dineInEnabled, pickupEnabled }, page, pageSize, total: matches.length, items };
}

function orderView(row, storeId) {
  if (row.order_source !== 'POS' || row.store_id !== storeId) throw new PosError('未找到当前门店的 POS 订单。');
  return {
    storeId, orderId: row.id, orderNo: row.order_no, status: row.status,
    orderType: row.order_type.toLowerCase(), payableCents: cents(row.payable_amount),
    items: row.items.map(item => ({
      skuId: item.sku_id, productName: item.product_name, skuName: item.sku_name,
      // OrderDetail.unit_price is the SKU base price. The quote includes selected extras.
      quantity: item.quantity, unitCents: cents(item.subtotal) / item.quantity, subtotalCents: cents(item.subtotal),
      selections: item.selections.map(s => ({ group: s.group_name, option: s.option_name, quantity: s.quantity })),
    })),
  };
}
