import type { MenuContract, OrderDetailContract, PosOrderInput, PosQuote, PosQuoteInput } from '@lingdian/contracts'
import { apiUrl } from '@/config/api'
import { fetchData, requestData } from '@/lib/api'

export function getPosMenu() {
  return requestData<MenuContract>(apiUrl('/merchant/pos/menu'), { signal: AbortSignal.timeout(20000) })
}

function post(body: PosQuoteInput | PosOrderInput) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  }
}

export const quotePosOrder = (input: PosQuoteInput) => fetchData<PosQuote>(apiUrl('/merchant/pos/quote'), post(input))
export const submitPosOrder = (input: PosOrderInput) => requestData<OrderDetailContract>(apiUrl('/merchant/pos/orders'), post(input))
