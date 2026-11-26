<template>
  <RouterView />
</template>

<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import { computed, onMounted, onUnmounted, watch, watchEffect } from 'vue'
import { setBrowserFavicon } from '@lingdian/common/utils'
import { merchantStore } from '@/auth/merchant-store'
import { useLocale } from '@/i18n/locale'
import { pageTitle } from '@/i18n/page-titles'
import { brandingImageUrl, loadPlatformBranding, loadStoreBranding, platformBranding, selectedStoreBranding } from '@/services/branding'
const route = useRoute(),
  { locale } = useLocale()
const activeStoreId = computed(() => route.meta.public ? '' : merchantStore.selectedId.value)
const branding = computed(() => (activeStoreId.value ? selectedStoreBranding.value : undefined) ?? platformBranding.value)

function refreshBranding() {
  void loadPlatformBranding()
  if (activeStoreId.value) void loadStoreBranding(activeStoreId.value)
}

watch(activeStoreId, (id) => { void loadStoreBranding(id) }, { immediate: true })
onMounted(() => {
  void loadPlatformBranding()
  window.addEventListener('focus', refreshBranding)
})
onUnmounted(() => window.removeEventListener('focus', refreshBranding))
watchEffect(() => {
  document.documentElement.lang = locale.value
  document.title = pageTitle(route.name, locale.value, route.query) + ' · ' + (branding.value?.name ?? 'LingDian')
  setBrowserFavicon(brandingImageUrl(branding.value?.iconUrl))
})
</script>
