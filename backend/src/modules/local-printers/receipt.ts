import type { OrderDetailContract } from '@lingdian/contracts';
import { formatReceipt, type ReceiptLine } from './receipt-format';

const businessTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const typeName = { DINE_IN: '堂食', TAKEOUT: '外卖', PICKUP: '自提' };
const rule: ReceiptLine = ['rule', '—'.repeat(21)];
const currency = (amount: number) => '¥' + amount.toFixed(2);

function itemRows(items: Pick<OrderDetailContract['items'][number], 'product_name' | 'sku_name' | 'quantity' | 'selections' | 'subtotal' | 'unit_price' | 'remark'>[]) {
  const lines: ReceiptLine[] = [rule];
  for (const item of items) {
    lines.push(['product', item.product_name]);
    if (item.sku_name) lines.push(['detail', item.sku_name]);
    let unitCents = Math.round(item.unit_price * 100);
    for (const option of item.selections) {
      const name = option.option_name || option.group_name;
      lines.push(['detail', name + (option.quantity > 1 ? ' ×' + option.quantity : '')]);
      // The order snapshot stores each option's delta for its selected quantity per item.
      unitCents += Math.round(option.price_delta * 100);
    }
    if (item.remark) lines.push(['detail', item.remark]);
    lines.push(['price', currency(unitCents / 100) + ' ×' + item.quantity, currency(item.subtotal)]);
  }
  lines.push(rule);
  return lines;
}

function finishReceipt(lines: ReceiptLine[], footer?: string | null) {
  const message = footer?.trim();
  if (message) {
    lines.push(rule);
    for (const line of message.split(/\r\n|[\r\n]/)) lines.push(['footer', line]);
  }
  return formatReceipt(lines);
}

export function orderReceipt(order: OrderDetailContract, copy: boolean, footer?: string | null) {
  const lines: ReceiptLine[] = [
    ['store', order.store_name], ['title', typeName[order.order_type] + (copy ? ' · 补打' : '')],
  ];
  if (order.pickup_code) lines.push(['pickup', order.pickup_code]);
  lines.push(['meta', order.order_no], ['meta', businessTime.format(new Date(order.created_at))]);
  lines.push(...itemRows(order.items));
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const goodsTotal = order.total_amount ?? order.payable_amount;
  const amount = order.payment_required === false ? goodsTotal : order.payable_amount;
  if (amount !== goodsTotal) lines.push(['previous', currency(goodsTotal)]);
  lines.push(['amount', count + '件', currency(amount)]);
  if (order.remark) lines.push(['note', order.remark]);
  if (order.order_type === 'TAKEOUT') {
    const recipient = [order.customer_name, order.customer_mobile].filter(Boolean).join(' ');
    const address = order.delivery_address ?? '';
    if (recipient) lines.push(['note', recipient]);
    const street = recipient && address.startsWith(recipient + ' ') ? address.slice(recipient.length + 1) : address;
    if (street) lines.push(['address', street]);
  }
  return finishReceipt(lines, footer);
}

export function testReceipt(storeName: string, now = new Date(), footer?: string | null) {
  return finishReceipt([
    ['store', storeName], ['title', '打印测试小票'],
    ['meta', businessTime.format(now)],
    ...itemRows([{ product_name: '示例商品', sku_name: '标准份', quantity: 2,
      unit_price: 6.17, subtotal: 12.34, selections: [], remark: null }]),
    ['amount', '2件', '¥12.34'],
  ], footer);
}
