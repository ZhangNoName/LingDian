<script setup lang="ts">
import { ToastList } from '@lingdian/console-ui/toast'
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { setBrowserFavicon } from '@lingdian/common/utils'
import { onMounted, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { notifications } from './components/ui/notifications'
import { brandingImageUrl, loadPlatformBranding, platformBranding, platformName } from './services/branding'

const route = useRoute()
onMounted(() => { void loadPlatformBranding().catch(() => undefined) })
watchEffect(() => {
  document.title = route.meta.title ? `${route.meta.title} · ${platformName.value}` : platformName.value
  setBrowserFavicon(brandingImageUrl(platformBranding.value?.iconUrl))
})
</script>

<template>
  <RouterView v-if="route.matched.length" />
  <ContentSkeleton v-else label="正在加载…" class="mx-auto max-w-5xl p-4 sm:p-8" />
  <ToastList :items="notifications.items.value" @dismiss="notifications.dismiss" />
</template>
