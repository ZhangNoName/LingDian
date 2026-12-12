import { createApp, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { expect, it, vi } from 'vitest'
import type { OrderDetailContract } from '@lingdian/contracts'
import { quotePosOrder, submitPosOrder } from '@/services/pos'
import { getMerchantOrder, updateMerchantOrderStatus } from '@/services/orders'
import CheckoutDialog from './CheckoutDialog.vue'

vi.mock('@/services/pos', () => ({ quotePosOrder: vi.fn(), submitPosOrder: vi.fn() }))
vi.mock('@/services/orders', () => ({ getMerchantOrder: vi.fn(), updateMerchantOrderStatus: vi.fn() }))
vi.mock('../orders/components/WechatNativePayment.vue', () => ({ default: { render: () => null } }))

const line = {
  key: '1', name: '拿铁', detail: '大杯', productId: 'p', cents: 1400,
  item: { skuId: 's', quantity: 2 },
}
const order = {
  id: 'o1', status: 'PENDING_PAYMENT', order_source: 'POS', payment_channel: 'CASH', payable_amount: 28,
} as OrderDetailContract

function mount(unitCents = 1400) {
  vi.mocked(quotePosOrder).mockResolvedValue({
    payableCents: unitCents * 2,
    items: [{ skuId: 's', productName: '拿铁', skuName: '大杯', quantity: 2, unitCents, subtotalCents: unitCents * 2 }],
  })
  const app = createApp(CheckoutDialog, { lines: [line], mode: 'pickup' })
  const page = { render: () => null }
  app.use(createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: page }, { path: '/orders', name: 'orders', component: page }],
  }))
  app.mount(document.createElement('div'))
  return app
}
function button(label: string) {
  return [...document.querySelectorAll('button')].find(el => el.textContent?.trim() === label || el.getAttribute('aria-label') === label)
}

it('blocks submission when a menu price has changed during checkout', async () => {
  const app = mount(1500)
  try {
    await vi.waitFor(() => expect(document.body.textContent).toContain('价格已变动'))
    expect(button('确认下单')?.disabled).toBe(true)
  } finally { app.unmount() }
})

it('retries an unknown outcome with the same request ID and requires separate cash confirmation', async () => {
  const submit = vi.mocked(submitPosOrder).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(order)
  vi.mocked(getMerchantOrder).mockResolvedValue({ ...order, allowed_statuses: ['PAID'] })
  vi.mocked(updateMerchantOrderStatus).mockResolvedValue({ ...order, status: 'PAID' })
  const app = mount()
  try {
    await vi.waitFor(() => expect(button('确认下单')?.disabled).toBe(false))
    button('确认下单')!.click()
    button('确认下单')!.click()
    await vi.waitFor(() => expect(button('重试原单')).toBeDefined())
    expect(submit).toHaveBeenCalledTimes(1)
    button('重试原单')!.click()
    await vi.waitFor(() => expect(button('确认已收现金')).toBeDefined())
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0])
    expect(submit.mock.calls[0]?.[0]).toMatchObject({ expectedPayableCents: 2800, orderType: 'pickup' })
    expect(getMerchantOrder).toHaveBeenCalledWith('o1')
    button('确认已收现金')!.click()
    await nextTick()
    expect(updateMerchantOrderStatus).not.toHaveBeenCalled()
    button('确认已收现金')!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('已支付'))
    expect(updateMerchantOrderStatus).toHaveBeenCalledTimes(1)
  } finally { app.unmount() }
})
