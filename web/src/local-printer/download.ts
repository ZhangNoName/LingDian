import { strToU8, zipSync } from 'fflate'
import mac from './agent/Print.command?raw'
import renderer from './agent/render-receipt.js?raw'
import spooler from './agent/ReceiptSpooler.cs?raw'
import windows from './agent/Print.ps1?raw'
import { apiUrl } from '@/config/api'

export function downloadPrinterAssistant(storeId: string, ticket: string) {
  const endpoint = new URL(apiUrl('/local-printers/' + encodeURIComponent(storeId)), location.origin)
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(endpoint.hostname))) {
    throw Error('收银电脑需要 HTTPS 地址或本机服务')
  }
  const bytes = zipSync({
    'pairing.json': strToU8(JSON.stringify({ endpoint: endpoint.href, ticket })),
    'Print.command': [strToU8(mac), { os: 3, attrs: 0o100755 * 65536 }],
    'render-receipt.js': strToU8(renderer),
    'ReceiptSpooler.cs': strToU8(spooler),
    'Print.ps1': strToU8('\uFEFF' + windows.replace(/\r?\n/g, '\r\n')),
  })
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'LingDian-USB-Printer.zip'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
