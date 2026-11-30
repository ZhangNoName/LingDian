import { merchantStore } from './merchant-store'
import { merchantSession } from './session'
import { apiUrl } from '../config/api'
import { reportMerchantHttpFailure } from '../logging/reporter'

export async function authenticatedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = normalizeInput(input)
  const user = merchantSession.getUser()
  const version = merchantSession.getSessionVersion()
  const storeId = merchantStore.selectedId.value
  const response = await fetch(request, requestInit(init, storeId))
  if (response.status !== 401) {
    reportMerchantHttpFailure(response)
    return response
  }

  if (!user || version !== merchantSession.getSessionVersion()) return response
  if (!(await merchantSession.refresh()) || version !== merchantSession.getSessionVersion()) return response

  const retryResponse = await fetch(request, requestInit(init, storeId))
  reportMerchantHttpFailure(retryResponse)
  if (retryResponse.status === 401 && version === merchantSession.getSessionVersion()) await merchantSession.handleUnauthorized()
  return retryResponse
}

function normalizeInput(input: RequestInfo | URL): RequestInfo | URL {
  return typeof input === 'string' && input.startsWith('/api/') ? apiUrl(input) : input
}

function requestInit(init: RequestInit | undefined, storeId: string): RequestInit {
  const headers = new Headers(init?.headers)
  const token = merchantSession.getAccessToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (storeId) headers.set('X-Store-Id', storeId)

  return { ...init, headers, credentials: 'include' }
}
