import type { BrandingConfig } from "@lingdian/contracts";
import { computed, shallowRef } from "vue";
import { buildApiUrl } from "@/config/api";
import { request } from "./request";

const branding = shallowRef<BrandingConfig>();
let pending: Promise<void> | undefined;

function imageUrl(path?: string | null) {
  return path ? buildApiUrl(path) : undefined;
}

export const customerBrandName = computed(() => branding.value?.name);
export const customerLogo = computed(() => imageUrl(branding.value?.logoUrl));
export const customerIcon = computed(() => imageUrl(branding.value?.iconUrl));
export const customerStoreIcon = computed(() => branding.value?.hasStoreIcon ? customerIcon.value : undefined);

export function loadCustomerBranding() {
  pending ??= request<BrandingConfig>("/branding/store", { requiresAuth: false })
    .then((config) => { branding.value = config; })
    .catch(() => undefined)
    .finally(() => { pending = undefined; });
  return pending;
}
