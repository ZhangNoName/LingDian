import { createApp, h, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import { useDisplayReceiver, useDisplaySender, type DisplayOrder } from './display'

const receipt: DisplayOrder = { store: 'Store', mode: 'pickup', rows: [] }

it('sends only to the opened screen on this origin, replays after reload, and clears on unmount', () => {
  const screen = { postMessage: vi.fn(), closed: false } as unknown as Window
  const open = vi.spyOn(window, 'open').mockReturnValue(screen)
  const app = createApp({
    setup() {
      const { openDisplay } = useDisplaySender(ref(receipt))
      openDisplay('/pos/display')
      return () => h('div')
    },
  })
  app.mount(document.createElement('div'))
  const ready = (source: Window, origin = location.origin) =>
    window.dispatchEvent(new MessageEvent('message', { source, origin, data: 'lingdian:display-ready' }))
  try {
    ready(screen, 'https://other.example')
    ready(window)
    expect(screen.postMessage).not.toHaveBeenCalled()
    ready(screen)
    ready(screen)
    expect(screen.postMessage).toHaveBeenCalledTimes(2)
    expect(screen.postMessage).toHaveBeenLastCalledWith({ type: 'lingdian:receipt', order: receipt }, location.origin)
  } finally { app.unmount(); open.mockRestore() }
  expect(screen.postMessage).toHaveBeenLastCalledWith({ type: 'lingdian:receipt', order: null }, location.origin)
})

it('clears a disconnected display even if the cashier window crashes', () => {
  vi.useFakeTimers()
  const opener = { postMessage: vi.fn() } as unknown as Window
  vi.stubGlobal('opener', opener)
  let order!: ReturnType<typeof useDisplayReceiver>
  const app = createApp({ setup() { order = useDisplayReceiver(); return () => h('div') } })
  app.mount(document.createElement('div'))
  try {
    window.dispatchEvent(new MessageEvent('message', {
      source: opener, origin: location.origin, data: { type: 'lingdian:receipt', order: receipt },
    }))
    expect(order.value).toEqual(receipt)
    vi.advanceTimersByTime(17000)
    expect(order.value).toBeUndefined()
  } finally { app.unmount(); vi.useRealTimers(); vi.unstubAllGlobals() }
})
