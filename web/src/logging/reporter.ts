import { createClientLogReporter, installBrowserErrorReporter } from '@lingdian/observability'
import { merchantSession } from '../auth/session'

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'

const reporter = createClientLogReporter('MERCHANT_WEB', async (event) => {
  const token = merchantSession.getAccessToken()
  if (!token) return
  await fetch(`${API_BASE}/system-logs/client-events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(event),
    keepalive: true,
  })
})

export const reportMerchantError = reporter.report
export const reportMerchantHttpFailure = reporter.reportHttpFailure
export const installMerchantErrorReporter = () => installBrowserErrorReporter(reporter)
