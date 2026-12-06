import { createApp } from 'vue'
import { expect, it, vi } from 'vitest'
import ReprintReceipt from './ReprintReceipt.vue'
import { printOrderCopy } from '@/local-printer/service'

vi.mock('@/local-printer/service', () => ({ printOrderCopy: vi.fn() }))

it('reuses the same request after a lost response, and creates a fresh request for an intentional second copy', async () => {
  const send = vi.mocked(printOrderCopy)
  send.mockRejectedValueOnce(Error('connection lost')).mockResolvedValue({
    id: 'job', kind: 'COPY', orderNo: '123', status: 'PENDING', updatedAt: new Date().toISOString(),
  })
  const host = document.createElement('div')
  const app = createApp(ReprintReceipt, { storeId: 'store', orderId: 'order' })
  try {
    app.mount(host)
    const button = host.querySelector('button')!
    button.click()
    await vi.waitFor(() => expect(host.textContent).toContain('补打未确认'))
    button.click()
    await vi.waitFor(() => expect(host.textContent).toContain('已加入打印队列'))
    expect(send.mock.calls[0]).toEqual(send.mock.calls[1])
    expect(send.mock.calls[0]?.slice(0, 2)).toEqual(['store', 'order'])
    button.click()
    await vi.waitFor(() => expect(send.mock.calls.length).toBe(3))
    expect(send.mock.calls[1]?.[2]).not.toBe(send.mock.calls[2]?.[2])
  } finally { app.unmount() }
})
