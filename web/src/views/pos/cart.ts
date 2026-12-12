import { selectionGroupsForSku, selectionLimits } from '@lingdian/contracts'
import type {
  MenuContract, PosOrderInput, PosQuote, PosQuoteInput, PosQuoteItem, ProductRecordContract, ProductSkuContract,
} from '@lingdian/contracts'

export type Mode = PosQuoteInput['orderType']
export type Group = ProductRecordContract['selection_groups'][number]['group']
export type Picks = Map<string, string[]>
export type Line = {
  key: string
  productId: string
  name: string
  detail: string
  cents: number
  item: PosQuoteItem
}

export function modes(store: MenuContract['store']): Mode[] {
  const values: Mode[] = []
  if (store.status.toLowerCase() !== 'open') return values
  if (store.dineInEnabled !== false) values.push('dine_in')
  if (store.pickupEnabled !== false) values.push('pickup')
  return values
}

export const minimum = (group: Group) => selectionLimits(group).min
export const maximum = (group: Group) => selectionLimits(group).max

export function defaults(groups: Group[]): Picks {
  return new Map(groups.map(group => [
    group.id, group.options.filter(o => o.is_active && o.is_default).slice(0, maximum(group)).map(o => o.id),
  ]))
}

export function makeLine(product: ProductRecordContract, sku: ProductSkuContract, picks: Picks): Line | undefined {
  if (!sku.is_active || !product.is_active || product.status !== 'ACTIVE' || sku.product_id !== product.id) return
  const groups = selectionGroupsForSku(product, sku.id)
  if ([...picks.keys()].some(id => !groups.some(group => group.id === id))) return
  const selections: NonNullable<PosQuoteItem['selections']> = []
  const labels = [sku.sku_name]
  let cents = Math.round(sku.price * 100)
  for (const group of groups) {
    const ids = picks.get(group.id) ?? []
    if (ids.length < minimum(group) || ids.length > maximum(group)) return
    const chosen = group.options.filter(o => o.is_active && ids.includes(o.id))
    if (chosen.length !== ids.length) return
    for (const option of chosen) {
      selections.push({ selectionGroupId: group.id, selectionOptionId: option.id })
      labels.push(option.name)
      cents += Math.round(option.price_delta * 100)
    }
  }
  if (!Number.isSafeInteger(cents) || cents < 0) return
  const key = JSON.stringify([sku.id, selections])
  return {
    key, productId: product.id, name: product.name, detail: labels.filter(Boolean).join(' · '), cents,
    item: { skuId: sku.id, quantity: 1, selections },
  }
}

// A required extra is part of the lowest price a guest can actually order.
function startingPrice(product: ProductRecordContract, sku: ProductSkuContract) {
  let cents = Math.round(sku.price * 100)
  const groups = selectionGroupsForSku(product, sku.id)
  for (const group of groups) {
    const limits = selectionLimits(group)
    const extras = group.options.filter(o => o.is_active)
      .map(o => Math.round(o.price_delta * 100)).sort((a, b) => a - b)
    if (Math.min(limits.max, extras.length) < limits.min) return
    for (const [i, extra] of extras.slice(0, limits.max).entries()) {
      if (i >= limits.min && extra >= 0) break
      cents += extra
    }
  }
  if (!Number.isSafeInteger(cents) || cents > 9_999_999_999) return
  return { sku, cents: Math.max(0, cents), hasOptions: !!groups.length }
}

export function menuCards(menu: MenuContract) {
  return menu.categories.flatMap(category => category.products.flatMap(product => {
    if (product.store_id !== menu.store.id || !product.is_active || product.status !== 'ACTIVE') return []
    const offers = product.skus.filter(s => s.is_active).map(s => startingPrice(product, s)).filter(o => !!o)
    const preferred = offers.find(o => o.sku.is_default) ?? offers[0]
    if (!preferred) return []
    const first = preferred.sku
    const variants = offers.map(o => o.sku)
    const quick = offers.length === 1 && !preferred.hasOptions ? makeLine(product, first, new Map()) : undefined
    const cents = Math.min(...offers.map(o => o.cents))
    return [{ product, categoryId: category.id, variants, first, quick, cents,
      search: [product.name, ...variants.map(s => s.sku_name)].join(' ').toLowerCase() }]
  }))
}
export type MenuCard = ReturnType<typeof menuCards>[number]

export const totalCents = (lines: Line[]) => lines.reduce((sum, l) => sum + l.cents * l.item.quantity, 0)
export const countItems = (lines: Line[]) => lines.reduce((sum, l) => sum + l.item.quantity, 0)

export function changeQuantity(lines: Line[], line: Line, delta: 1 | -1) {
  const current = lines.find(l => line.key === l.key)
  if (!current) return delta > 0 ? [line, ...lines] : lines
  const quantity = current.item.quantity + delta
  if (quantity > 99) return lines
  if (!quantity) return lines.filter(l => l !== current)
  return lines.map(l => l === current ? { ...l, item: { ...l.item, quantity } } : l)
}

// Revalidate the original choices on a menu refresh. Keep invalid rows visible for removal.
export function reconcile(lines: Line[], cards: MenuCard[]) {
  const products = new Map(cards.map(card => [card.product.id, card]))
  const invalid = new Set<string>()
  const updated = lines.map(line => {
    const card = products.get(line.productId)
    const sku = card?.variants.find(s => s.id === line.item.skuId)
    const picks: Picks = new Map()
    for (const s of line.item.selections ?? []) {
      const id = s.selectionGroupId!
      picks.set(id, [...(picks.get(id) ?? []), s.selectionOptionId])
    }
    const next = card && sku && makeLine(card.product, sku, picks)
    if (!next) {
      invalid.add(line.key)
      return line
    }
    return { ...next, item: { ...next.item, quantity: line.item.quantity } }
  })
  return { lines: updated, invalid }
}

export function confirmedOrder(lines: Line[], mode: Mode, quote: PosQuote, clientRequestId: string, remark: string): PosOrderInput | undefined {
  if (!lines.length || lines.length !== quote.items.length || quote.payableCents !== totalCents(lines)) return
  for (const [index, line] of lines.entries()) {
    const row = quote.items[index]
    if (!row || row.skuId !== line.item.skuId || row.quantity !== line.item.quantity
      || row.unitCents !== line.cents || row.subtotalCents !== line.cents * row.quantity) return
  }
  return {
    clientRequestId, orderType: mode, expectedPayableCents: quote.payableCents,
    items: lines.map(line => ({ ...line.item, expectedUnitCents: line.cents })),
    ...(remark.trim() && { remark: remark.trim() }),
  }
}
