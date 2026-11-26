import type { BrandingConfig } from '@lingdian/contracts'
import { computed, shallowRef } from 'vue'
import { adminRequest } from '../auth/api-client'
import { readApiEnvelope } from '../auth/api-response'

const apiBase = (import.meta.env.VITE_API_BASE ?? '/api').replace(/\/$/, '')
const branding = shallowRef<BrandingConfig>()
export const platformBranding = computed(() => branding.value)
export const platformName = computed(() => branding.value?.name ?? '零点平台')
export const platformLogo = computed(() => brandingImageUrl(branding.value?.logoUrl))
let pending: Promise<BrandingConfig> | undefined

export function brandingImageUrl(path?: string | null) {
  return path ? `${apiBase}${path}` : undefined
}

export function loadPlatformBranding() {
  pending ??= fetch(`${apiBase}/branding`)
    .then(readApiEnvelope<BrandingConfig>)
    .then((data) => (branding.value = data))
    .finally(() => { pending = undefined })
  return pending
}

export async function savePlatformBranding(body: FormData) {
  const data = await adminRequest<BrandingConfig>('/admin/branding', { method: 'PATCH', body })
  branding.value = data
  return data
}
