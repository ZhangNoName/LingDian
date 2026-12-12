import { describe, expect, it } from 'vitest'
import type { MenuContract, PosQuote, ProductRecordContract } from '@lingdian/contracts'
import { selectionGroupsForSku, selectionLimits } from '@lingdian/contracts'
import { changeQuantity, confirmedOrder, countItems, defaults, makeLine, menuCards, modes, reconcile, totalCents } from './cart'
import { displayRows } from './display'

function menu() {
  return {
    store: { id: 'store', status: 'open', name: 'Cafe' },
    categories: [{
      id: 'c', name: 'Drinks', sort_order: 1, products: [{
        id: 'p', store_id: 'store', name: 'Latte', status: 'ACTIVE', is_active: true,
        skus: [{ id: 's', product_id: 'p', sku_name: 'Large', is_active: true, price: 12.1, stock_count: 0 }],
        selection_groups: [],
      } as unknown as ProductRecordContract],
    }],
  } satisfies MenuContract
}

const extra = {
  scope: 'PRODUCT', is_enabled: true,
  group: {
    id: 'milk', name: 'Milk', is_active: true, is_required: true, min_select: 0, max_select: 2, selection_mode: 'SINGLE',
    options: [
      { id: 'oat', is_active: true, price_delta: 0.2, name: 'Oat', is_default: true },
      { id: 'soy', is_active: true, price_delta: 0, name: 'Soy' },
      { id: 'old', is_active: false, price_delta: 0, name: 'Unavailable' },
    ],
  },
} as ProductRecordContract['selection_groups'][number]

describe('POS menu and cart', () => {
  it('only offers enabled modes, active variants and items from this store', () => {
    const m = menu()
    expect(modes(m.store)).toEqual(['dine_in', 'pickup'])
    expect(modes({ ...m.store, dineInEnabled: false })).toEqual(['pickup'])
    expect(modes({ ...m.store, status: 'RESTING' })).toEqual([])
    const product = m.categories[0]!.products[0]!
    m.categories[0]!.products.push({ ...product, store_id: 'other' }, { ...product, status: 'SOLD_OUT' })
    expect(menuCards(m)).toHaveLength(1)
    product.skus[0]!.is_active = false
    expect(menuCards(m)).toEqual([])
  })

  it('merges only identical choices, counts cents and never mutates the menu defaults', () => {
    const m = menu()
    const card = menuCards(m)[0]!
    const line = card.quick!
    let lines = changeQuantity([], line, 1)
    lines = changeQuantity(lines, line, 1)
    expect(totalCents(lines)).toBe(2420)
    expect(line.item.quantity).toBe(1)
    expect(changeQuantity(lines, line, -1)[0]?.item.quantity).toBe(1)
    for (let i = 0; i < 100; i++) lines = changeQuantity(lines, line, 1)
    expect(countItems(lines)).toBe(99)
    expect(changeQuantity([line], line, -1)).toHaveLength(0)
  })

  it('applies variant overrides once, filters unavailable choices, and enforces selection limits', () => {
    const m = menu()
    const p = m.categories[0]!.products[0]!
    p.selection_groups = [
      extra,
      { ...extra, scope: 'VARIANT', target_variant_id: 's', group: { ...extra.group, name: 'Override' } },
      { ...extra, scope: 'VARIANT', target_variant_id: 'other', group: { ...extra.group, id: 'not-this-size' } },
    ]
    const card = menuCards(m)[0]!
    expect(card.quick).toBeUndefined()
    const groups = selectionGroupsForSku(p, 's')
    expect(groups.map(g => g.name)).toEqual(['Override'])
    expect(selectionLimits(groups[0]!)).toEqual({ min: 1, max: 1 })
    for (const picks of [[], ['oat', 'soy'], ['old'], ['missing']]) {
      expect(makeLine(p, card.first, new Map([['milk', picks]]))).toBeUndefined()
    }
    const oat = makeLine(p, card.first, defaults(groups))!
    const soy = makeLine(p, card.first, new Map([['milk', ['soy']]]))!
    const lines = changeQuantity([oat], soy, 1)
    expect(lines).toHaveLength(2)
    expect(totalCents(lines)).toBe(2440)
    expect(displayRows([oat])).toEqual([{ name: 'Latte', detail: 'Large · Oat', quantity: 1, cents: 1230 }])
    p.selection_groups = []
    expect(reconcile(lines, menuCards(m)).invalid.size).toBe(2)
  })

  it('includes required surcharges in the starting price and excludes unavailable combinations', () => {
    const m = menu()
    const required = structuredClone(extra)
    required.group.options = required.group.options.slice(0, 1)
    m.categories[0]!.products[0]!.selection_groups = [required]
    expect(menuCards(m)[0]?.cents).toBe(1230)
    required.group.options[0]!.is_active = false
    expect(menuCards(m)).toEqual([])
  })

  it('reconciles refreshed prices and keeps removed rows visible until the cashier resolves them', () => {
    const m = menu()
    const row = menuCards(m)[0]!.quick!
    const lines = changeQuantity([row], row, 1)
    m.categories[0]!.products[0]!.skus[0]!.price = 15
    expect(totalCents(reconcile(lines, menuCards(m)).lines)).toBe(3000)
    expect(reconcile(lines, [])).toEqual({ lines, invalid: new Set([row.key]) })
  })

  it('requires the quoted SKU, quantity, unit, subtotal and total to agree before creating an order', () => {
    const line = menuCards(menu())[0]!.quick!
    const item = { skuId: 's', productName: 'Latte', skuName: 'Large', quantity: 1, unitCents: 1210, subtotalCents: 1210 }
    const quote = { items: [item], payableCents: 1210 }
    const request = (result: PosQuote) => confirmedOrder([line], 'pickup', result, 'same-request', '  6  ')
    expect(request(quote)).toEqual({
      items: [{ ...line.item, expectedUnitCents: 1210 }],
      expectedPayableCents: 1210, orderType: 'pickup', clientRequestId: 'same-request', remark: '6',
    })
    expect(request({ items: [], payableCents: 1210 })).toBeUndefined()
    for (const change of [{ skuId: 'other' }, { unitCents: 1209 }, { quantity: 2 }, { subtotalCents: 1211 }]) {
      expect(request({ items: [{ ...item, ...change }], payableCents: 1210 })).toBeUndefined()
    }
    expect(request({ ...quote, payableCents: 1211 })).toBeUndefined()
  })
})
