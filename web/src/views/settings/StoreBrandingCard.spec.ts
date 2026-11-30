import { createApp } from 'vue'
import { expect, it, vi } from 'vitest'
import StoreBrandingCard from './StoreBrandingCard.vue'
import { saveStoreIcon } from '@/services/branding'

vi.mock('@/services/branding', async () => {
  const { ref } = await import('vue')
  return {
    brandingImageUrl: (url?: string) => url,
    platformBranding: ref({}),
    selectedStoreBranding: ref({ hasStoreIcon: false }),
    storeBrandingLoadFailed: ref(false),
    saveStoreIcon: vi.fn(),
  }
})

it('uploads a selected store icon immediately and retries a failed request with the same file', async () => {
  const save = vi.mocked(saveStoreIcon)
  save.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
  const originalUrl = URL
  class PreviewUrl extends originalUrl {
    static createObjectURL = () => 'blob:preview'
    static revokeObjectURL = () => {}
  }
  vi.stubGlobal('URL', PreviewUrl)
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(StoreBrandingCard, { storeId: 'store-1', storeName: 'Test' })
  try {
    app.mount(host)
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!
    const open = vi.spyOn(input, 'click')
    host.querySelector<HTMLButtonElement>('#store-brand-icon')!.click()
    expect(open).toHaveBeenCalledOnce()
    const file = new File(['icon'], 'icon.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change'))
    expect(save).toHaveBeenCalledExactlyOnceWith('store-1', file)
    await vi.waitFor(() => expect(host.querySelector('[role=alert]')).toBeTruthy())
    const retry = host.querySelector<HTMLButtonElement>('button[type=submit]')!
    expect(retry.textContent).toContain('重试')
    retry.click()
    await vi.waitFor(() => expect(host.textContent).toContain('门店图标已更新'))
    expect(save).toHaveBeenNthCalledWith(2, 'store-1', file)
    expect(host.querySelector('button[type=submit]')).toBeNull()
  } finally {
    app.unmount()
    host.remove()
    vi.unstubAllGlobals()
  }
})
