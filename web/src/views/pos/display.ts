import { onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import type { OrderStatus } from '@lingdian/contracts'
import type { Line, Mode } from './cart'

export type DisplayOrder = {
  store: string
  mode: Mode
  rows: ReturnType<typeof displayRows>
  status?: OrderStatus
  pickupCode?: string | null
  qr?: string
}

// Only customer-facing fields can cross the window boundary.
export function displayRows(lines: Line[]) {
  return lines.map(({ name, detail, cents, item }) => ({ name, detail, cents, quantity: item.quantity }))
}

const ready = 'lingdian:display-ready'
const message = 'lingdian:receipt'

export function useDisplaySender(snapshot: Ref<DisplayOrder>) {
  const state = ref<'off' | 'opening' | 'connected' | 'failed'>('off')
  let screen: Window | null = null
  let heartbeat: number | undefined
  function send() {
    if (!screen || screen.closed) return stop()
    screen.postMessage({ type: message, order: snapshot.value }, window.location.origin)
  }
  function receive(event: MessageEvent) {
    if (screen && event.origin === location.origin && event.source === screen && event.data === ready) {
      state.value = 'connected'
      send()
    }
  }
  function stop() {
    if (screen && !screen.closed) screen.postMessage({ type: message, order: null }, location.origin)
    window.clearInterval(heartbeat)
    screen = null
    state.value = 'off'
  }
  function openDisplay(href: string) {
    if (screen && !screen.closed && state.value === 'connected') {
      screen.focus()
      send()
      return
    }
    stop()
    screen = window.open(href, '_blank', 'popup,width=1080,height=800')
    if (!screen) { state.value = 'failed'; return }
    state.value = 'opening'
    heartbeat = window.setInterval(() => {
      if (state.value === 'opening') state.value = 'failed'
      if (screen?.closed) stop()
      else if (state.value === 'connected') send()
    }, 5000)
  }
  window.addEventListener('message', receive)
  window.addEventListener('pagehide', stop)
  watch(snapshot, () => { if (state.value === 'connected') send() })
  onBeforeUnmount(() => {
    stop()
    window.removeEventListener('message', receive)
    window.removeEventListener('pagehide', stop)
  })
  return { state, openDisplay }
}

export function useDisplayReceiver() {
  const order = shallowRef<DisplayOrder>()
  let timeout: number | undefined
  function clear() {
    window.clearTimeout(timeout)
    order.value = undefined
  }
  function receive(event: MessageEvent) {
    if (!window.opener || event.source !== window.opener || event.origin !== location.origin || event.data?.type !== message) return
    clear()
    if (!event.data.order) return
    order.value = event.data.order
    timeout = window.setTimeout(clear, 16000)
  }
  function connect() { window.opener?.postMessage(ready, location.origin) }
  window.addEventListener('message', receive)
  window.addEventListener('pageshow', connect)
  window.addEventListener('pagehide', clear)
  connect()
  onBeforeUnmount(() => {
    clear()
    window.removeEventListener('message', receive)
    window.removeEventListener('pageshow', connect)
    window.removeEventListener('pagehide', clear)
  })
  return order
}
