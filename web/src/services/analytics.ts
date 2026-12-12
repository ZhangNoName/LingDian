import type { MerchantAnalytics } from '@lingdian/contracts'
import { apiUrl } from '@/config/api'
import { requestData } from '@/lib/api'

export function getMerchantAnalytics(period: { fromDate: string; toDate: string; timeZone: string }) {
  return requestData<MerchantAnalytics>(apiUrl(`/merchant/analytics?${new URLSearchParams(period)}`))
}
