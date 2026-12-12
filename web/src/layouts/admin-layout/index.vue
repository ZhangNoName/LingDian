<template>
  <Dialog v-model:open="navigation.isMobileOpen.value">
    <div class="flex h-dvh overflow-hidden bg-background">
      <AppSidebar
        id="merchant-desktop-navigation"
        :collapsed="navigation.isDesktopCollapsed.value"
        :user-label="userLabel"
        :logging-out="loggingOut"
        @profile="openNickname"
        @logout="logout"
        @expand="navigation.toggleDesktop"
      />

      <div class="min-w-0 flex flex-1 flex-col overflow-hidden">
        <AppHeader
          :title="pageTitle"
          :sidebar-collapsed="navigation.isDesktopCollapsed.value"
          @toggle-desktop-sidebar="navigation.toggleDesktop"
        >
          <template v-if="merchantStore.stores.value.length" #default>
            <SelectField
              :model-value="merchantStore.selectedId.value"
              class="min-w-0 max-w-48 md:max-w-60"
              :aria-label="locale === 'en-US' ? 'Store' : '当前门店'"
              @update:model-value="changeStore"
              :options="[
                { value: '', label: locale === 'en-US' ? 'Select a store' : '请选择门店', disabled: true },
                ...merchantStore.stores.value.map((store) => ({ value: store.id, label: store.name })),
              ]"
            />
            <InventoryAlertNotice v-if="storeReady" :key="merchantStore.selectedId.value" :store-id="merchantStore.selectedId.value" />
          </template>
        </AppHeader>
        <main class="min-h-0 flex-1 overflow-y-auto px-(--console-gutter) py-(--console-gutter)">
          <div class="mx-auto min-w-0 max-w-(--console-content-width)" :class="{ 'h-full': route.name === 'pos' }">
            <ContentSkeleton v-if="loadingStores && !accountPage" :label="locale === 'en-US' ? 'Loading stores…' : '正在加载门店…'"
              :layout="route.name === 'dashboard' ? 'dashboard' : route.name === 'settings' || route.name === 'stores' ? 'cards' : 'list'" />
            <div v-else-if="!storeReady && !accountPage" class="rounded-xl border bg-card p-8 text-sm" role="status">
              <p>{{ storeLoadError ? (locale === 'en-US' ? 'Could not load authorized stores.' : '无法加载授权门店，请重试。') : (locale === 'en-US' ? 'Select an authorized store to continue.' : '请选择已授权门店后继续。') }}</p>
              <DataActionButton v-if="storeLoadError" action="refresh" :label="locale === 'en-US' ? 'Retry' : '重试'" class="mt-3" @click="loadStores" />
            </div>
            <RouterView v-else :key="merchantStore.selectedId.value" />
          </div>
        </main>
      </div>

      <DialogContent
        side="left"
        class="flex w-[min(16rem,calc(100vw-3rem))] flex-col p-0"
        :close-label="locale === 'en-US' ? 'Close navigation' : '关闭导航菜单'"
        :aria-describedby="undefined"
      >
        <DialogTitle class="sr-only">{{ locale === 'en-US' ? 'Store navigation' : '商家导航' }}</DialogTitle>
        <AppSidebar
          mobile
          class="min-h-0 flex-1"
          :collapsed="false"
          :user-label="userLabel"
          :logging-out="loggingOut"
          @profile="openNickname"
          @navigate="navigation.closeMobile"
          @logout="logout"
        />
      </DialogContent>
    </div>
  </Dialog>
  <ChangePasswordDialog />
  <NicknameDialog v-model:open="nicknameOpen" v-model:nickname="savedNickname" :fallback-name="defaultUserLabel" @closed="restoreNicknameFocus" @saved="nicknameSaved = true" />
  <ToastList :items="nicknameSaved ? [{ id: 1, text: accountText('nicknameSaved'), tone: 'success' }] : []" @dismiss="nicknameSaved = false" />
</template>

<script setup lang="ts">
import { ToastList } from '@lingdian/console-ui/toast'
import ChangePasswordDialog from '@/components/account/ChangePasswordDialog.vue'
import NicknameDialog from '@/components/account/NicknameDialog.vue'
import { openNicknameDialogKey } from '@/components/account/nickname-dialog'
import { useAccountLocale } from '@/i18n/account'
import InventoryAlertNotice from '@/components/layout/InventoryAlertNotice.vue'
import { computed, onMounted, provide, ref, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { Dialog, DialogContent, DialogTitle } from '@lingdian/console-ui/dialog'
import { useMediaQuery } from '@vueuse/core'
import { merchantStore } from '@/auth/merchant-store'
import { listMerchantStores } from '@/services/integrations'
import { merchantSession } from '@/auth/session'
import DataActionButton from '@/components/DataActionButton.vue'
import { SelectField } from '@lingdian/console-ui/select'
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import AppHeader from '@/components/layout/app-header/index.vue'
import AppSidebar from '@/components/layout/app-sidebar/index.vue'
import { createNavigationState } from './navigation-state'
import {pageTitle as localizedPageTitle} from '@/i18n/page-titles'
import { useLocale } from '@/i18n/locale'
import { warehouseViewLockKey } from '@/config/warehouse-view-lock'

const route = useRoute()
const router = useRouter()
const { t: accountText } = useAccountLocale()
const nicknameOpen = ref(false)
const nicknameSaved = ref(false)
let nicknameTrigger: HTMLElement | null = null
function openNickname(event?: MouseEvent) {
  nicknameTrigger = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null
  nicknameSaved.value = false
  nicknameOpen.value = true
}
provide(openNicknameDialogKey, openNickname)
watch(() => route.name === 'settings' && route.query.edit === 'nickname', requested => {
  if (requested) openNickname()
}, { immediate: true })
watch(nicknameOpen, open => {
  if (!open && route.name === 'settings' && route.query.edit === 'nickname') {
    void router.replace({ query: { ...route.query, edit: undefined }, hash: route.hash })
  }
})
function restoreNicknameFocus(event: Event) {
  event.preventDefault()
  const target = nicknameTrigger?.getClientRects().length ? nicknameTrigger :
    document.querySelector<HTMLElement>('main [aria-haspopup="dialog"][data-nickname-trigger]')
  target?.focus({ preventScroll: true })
  nicknameTrigger = null
}
const navigation = createNavigationState()
provide(warehouseViewLockKey, ref(false))
const merchantUser = merchantSession.getUser()
const loggingOut = ref(false)
const loadingStores = ref(true)
const storeLoadError = ref(false)
const accountPage = computed(() => route.name === 'change-password')
const storeReady = computed(() => !loadingStores.value && !storeLoadError.value && !!merchantStore.selectedId.value)

const { locale } = useLocale()
const pageTitle = computed(() => localizedPageTitle(route.name, locale.value, route.query))
const savedNickname = ref<string | null>()
const userLabel = computed(() => savedNickname.value ?? defaultUserLabel.value)
const defaultUserLabel = computed(() => merchantUser ? `${locale.value === 'en-US' ? 'Merchant' : '商家'} ${merchantUser.userId.slice(-6)}` : locale.value === 'en-US' ? 'Merchant' : '商家账号')

async function loadStores() {
  loadingStores.value = true
  storeLoadError.value = false
  try { merchantStore.setStores(await listMerchantStores()) }
  catch { storeLoadError.value = true }
  finally { loadingStores.value = false }
}
async function changeStore(id: string) {
  if (route.name === 'orders' && route.query.orderId) await router.replace({ query: { ...route.query, orderId: undefined } })
  if (route.name === 'products' && route.query.productId) await router.replace({ query: { ...route.query, productId: undefined } })
  if (route.name === 'warehouse') {
    const query = { ...route.query }
    for (const key of ['materialId', 'alertId', 'stocktakeId', 'purchaseId', 'pendingItemId', 'replenishmentItemId', 'receiptItemId', 'receiptSupplierId', 'itemId', 'analysisItem', 'trendItem', 'trendStartAt', 'trendEndAt', 'trendDay', 'trendPage']) delete query[key]
    if (Object.keys(query).length !== Object.keys(route.query).length) await router.replace({ query })
  }
  merchantStore.select(id)
  navigation.closeMobile()
}

async function logout() {
  if (loggingOut.value) return
  loggingOut.value = true
  try {
    await merchantSession.logout()
  } catch {
    await router.replace({name:'login',query:{notice:'logout-unconfirmed'}})
    return
  } finally {
    loggingOut.value = false
    if(router.currentRoute.value.name!=='login')await router.replace({ name: 'login' })
  }
}

watch(() => route.fullPath, navigation.closeMobile)
watch(useMediaQuery('(min-width: 48rem)'), (desktop) => {
  if (desktop) navigation.closeMobile()
})
onMounted(loadStores)
</script>
