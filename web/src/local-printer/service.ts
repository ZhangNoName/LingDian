import { apiUrl } from '@/config/api'
import { requestData } from '@/lib/api'

export type PrintJob = {
  id: string
  kind: 'ORDER' | 'COPY' | 'TEST'
  status: 'PENDING' | 'DISPATCHING' | 'SUBMITTED' | 'PDF_SAVED' | 'FAILED'
  orderNo: string | null
  updatedAt: string
}

export type PrinterStatus = { footer: string; printerName: string | null; online: boolean; autoPrint: boolean; latest: PrintJob | null }

function url(storeId: string, path = '') {
  return apiUrl('/merchant/stores/' + encodeURIComponent(storeId) + '/local-printer' + path)
}

function json(method: string, value: unknown) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) }
}

export const printerStatus = (store: string) => requestData<PrinterStatus>(url(store))
export const pairPrinter = (store: string) => requestData<{ ticket: string }>(url(store, '/pair'), { method: 'POST' })
export const disconnectPrinter = (store: string) => requestData(url(store), { method: 'DELETE' })
export const setAutoPrint = (store: string, enabled: boolean) => requestData<PrinterStatus>(url(store), json('PATCH', { enabled }))
export const saveReceiptFooter = (store: string, footer: string) => requestData<{ footer: string }>(url(store, '/footer'), json('PATCH', { footer }))
export const testPrinter = (store: string, requestId: string) => requestData<PrintJob>(url(store, '/test'), json('POST', { requestId }))
export const printOrderCopy = (store: string, orderId: string, requestId: string) =>
  requestData<PrintJob>(url(store, '/orders/' + encodeURIComponent(orderId) + '/copy'), json('POST', { requestId }))
