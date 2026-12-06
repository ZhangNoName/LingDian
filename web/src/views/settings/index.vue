<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { readMerchantViewData } from '@/lib/merchant-view-data'
import DataActionButton from '@/components/DataActionButton.vue'
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import type { IntegrationCapabilityContract, IntegrationProvider } from '@lingdian/contracts'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { merchantStore } from '@/auth/merchant-store'
import { listStoreIntegrations, setStoreIntegrationEnabled } from '@/services/integrations'
import { loadSingleStoreCapabilities, assertCapabilitiesForStore } from './settings-state'
import { useSettingsLocale, type SettingsKey } from './messages'
import ReceiptPrinterDialog from './ReceiptPrinterDialog.vue'
import { usePrinterLocale } from '@/local-printer/messages'
import IntegrationConnection from './IntegrationConnection.vue'
import StoreBrandingCard from './StoreBrandingCard.vue'
import { openNicknameDialogKey } from '@/components/account/nickname-dialog'
const openNickname = inject(openNicknameDialogKey)
const router = useRouter()
const route = useRoute()
const pt = usePrinterLocale()
const { t, locale } = useSettingsLocale(),
  stores = computed(() => merchantStore.stores.value.filter((store) => store.id === merchantStore.selectedId.value)),
  store = computed(() => (stores.value.length === 1 ? stores.value[0] : undefined)),
  capabilities = ref<IntegrationCapabilityContract[]>([]),
  loading = ref(true),
  changing = ref<IntegrationProvider>(),
  error = ref<SettingsKey>(),
  notice = ref(false)
let sequence = 0,
  disposed = false
async function load(refresh = true) {
  const current = ++sequence
  loading.value = true
  error.value = undefined
  notice.value = false
  try {
    const selected = stores.value
    const result = await readMerchantViewData(
      ['store-integrations', store.value?.id],
      () => loadSingleStoreCapabilities(selected, listStoreIntegrations),
      refresh,
    )
    if (current === sequence) capabilities.value = result.capabilities
  } catch (e) {
    if (current === sequence)
      error.value = e instanceof Error && e.message === 'settings.storeMismatch' ? 'storeMismatch' : 'failed'
  } finally {
    if (current === sequence) loading.value = false
  }
}
watch(
  () => merchantStore.selectedId.value,
  () => {
    sequence++
    capabilities.value = []
    void load(false)
  },
  { immediate: true },
)
async function toggle(item: IntegrationCapabilityContract) {
  if (changing.value || !store.value || !item.available || loading.value) return
  const id = store.value.id
  changing.value = item.provider
  error.value = undefined
  notice.value = false
  try {
    const updated = await setStoreIntegrationEnabled(id, item.provider, !item.enabled)
    if (disposed || id !== merchantStore.selectedId.value) return
    assertCapabilitiesForStore([updated], id)
    if (updated.provider !== item.provider) throw Error('settings.storeMismatch')
    updateCapability(updated)
  } catch (e) {
    if (!disposed)
      error.value = e instanceof Error && e.message === 'settings.storeMismatch' ? 'storeMismatch' : 'saveFailed'
  } finally {
    changing.value = undefined
  }
}
function updateCapability(updated: IntegrationCapabilityContract) {
  if (disposed || updated.store_id !== store.value?.id) return
  capabilities.value = capabilities.value.map(row => row.provider === updated.provider ? updated : row)
  notice.value = true
}
onBeforeUnmount(() => {
  disposed = true
  sequence++
})
</script>
<template>
  <section class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5" :lang="locale">
    <Card class="gap-0 p-5">
      <h2 class="font-semibold">{{ t('account') }}</h2>
      <div class="mt-4 flex flex-wrap gap-3">
        <Button type="button" variant="outline" aria-haspopup="dialog" data-nickname-trigger @click="openNickname">{{ t('nickname') }}</Button>
        <Button type="button" variant="outline" aria-haspopup="dialog" data-password-trigger
          @click="router.replace({ query: { ...route.query, edit: 'password' }, hash: route.hash })">{{ t('password') }}</Button>
      </div>
    </Card>
    <StoreBrandingCard v-if="store" :key="store.id" :store-id="store.id" :store-name="store.name" />
    <Card class="min-w-0 p-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="font-semibold">{{ t('integrations') }}</h2>
          <p v-if="store" class="mt-1 break-words text-sm">{{ store.name }} · {{ store.code }}</p>
        </div>
        <DataActionButton action="refresh" :label="t('refresh')" :disabled="loading || !!changing || !store" @click="load()" />
      </div>
      <p v-if="notice" role="status" class="text-sm text-status-success-ink">{{ t('saved') }}</p>
      <div v-if="error" role="alert">
        <p class="text-sm text-destructive">{{ t(error) }}</p>
        <DataActionButton action="refresh" :label="t('refresh')" v-if="!changing" class="mt-3" @click="load()" />
      </div>
      <p v-if="!store" role="status" class="text-sm text-muted-foreground">{{ t('noStore') }}</p>
      <ContentSkeleton v-else-if="loading" :label="t('loading')" layout="cards" :count="2" />
      <div v-else-if="!error || error === 'saveFailed'" class="grid min-w-0 gap-3 lg:grid-cols-2">
        <p v-if="!capabilities.length" class="text-sm text-muted-foreground">{{ t('empty') }}</p>
        <Card v-for="item in capabilities" :key="item.store_id + item.provider" class="min-w-0 gap-3 p-4"
          :class="{ 'console-action-card': item.provider === 'RECEIPT_PRINTER' || (item.can_configure && !item.available && !changing) }">
          <template v-if="item.provider === 'RECEIPT_PRINTER'">
            <h3 class="font-medium">{{ t(item.provider) }}</h3>
            <ReceiptPrinterDialog :store-id="store.id" :store-name="store.name">
              <p v-if="error" role="alert" class="mb-3 text-sm text-destructive">{{ t(error) }}</p>
              <IntegrationConnection :item="item" :store-name="store.name" :title="pt('gateway')" :changing="changing"
                @toggle="toggle" @connected="updateCapability" />
            </ReceiptPrinterDialog>
          </template>
          <IntegrationConnection v-else :item="item" :store-name="store.name" :title="t(item.provider)" :changing="changing"
            @toggle="toggle" @connected="updateCapability" />
        </Card>
      </div>
    </Card>
  </section>
</template>
