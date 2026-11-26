import type { BrandingConfig } from '@lingdian/contracts'
import type { ResponseEnvelope } from '@lingdian/common'
import { computed, ref, shallowRef } from 'vue'
import { merchantStore } from '@/auth/merchant-store'
import { apiUrl } from '@/config/api'
import { requestData } from '@/lib/api'

const platform = shallowRef<BrandingConfig>()
const store = shallowRef<{ id: string; config: BrandingConfig }>()
export const platformBranding = computed(() => platform.value)
export const selectedStoreBranding = computed(() => store.value?.id === merchantStore.selectedId.value ? store.value.config : undefined)
export const storeBrandingLoadFailed = ref(false)
let platformRequest: Promise<void> | undefined
let storeRequest: AbortController | undefined

export function brandingImageUrl(path?: string | null) {
  return path ? apiUrl(path) : undefined
}

async function readBranding(path: string, signal?: AbortSignal) {
  const response = await fetch(apiUrl(path), { signal })
  const body = await response.json() as ResponseEnvelope<BrandingConfig>
  if (!response.ok || body.code !== 0) throw new Error(body.msg)
  return body.data
}

export function loadPlatformBranding() {
  platformRequest ??= readBranding('/branding')
    .then((config) => { platform.value = config })
    .catch(() => undefined)
    .finally(() => { platformRequest = undefined })
  return platformRequest
}

export async function loadStoreBranding(id: string) {
  storeRequest?.abort()
  storeBrandingLoadFailed.value = false
  if (store.value?.id !== id) store.value = undefined
  if (!id) return
  const request = new AbortController()
  storeRequest = request
  try {
    const config = await readBranding(`/branding/store?storeId=${encodeURIComponent(id)}`, request.signal)
    if (!request.signal.aborted) store.value = { id, config }
  } catch {
    if (!request.signal.aborted) storeBrandingLoadFailed.value = true
  } finally {
    if (storeRequest === request) storeRequest = undefined
  }
}

export async function saveStoreIcon(id: string, file: File | null) {
  const url = apiUrl(`/merchant/stores/${encodeURIComponent(id)}/branding/icon`)
  const body = file ? new FormData() : undefined
  if (body && file) body.set('icon', file)
  const config = await requestData<BrandingConfig>(url, { method: file ? 'PUT' : 'DELETE', body })
  if (id !== merchantStore.selectedId.value) return
  storeRequest?.abort()
  storeBrandingLoadFailed.value = false
  store.value = { id, config }
}
