<template>
  <aside
    :class="[
      'h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground',
      mobile ? 'flex' : 'hidden shrink-0 border-r border-sidebar-border motion-safe:transition-[width] motion-safe:duration-200 md:flex',
      !mobile && (collapsed ? 'w-16' : 'w-56'),
    ]"
  >
    <div class="flex h-(--console-header-height) shrink-0 items-center gap-2.5 border-b border-sidebar-border text-foreground" :class="collapsed ? 'justify-center' : 'px-4'">
      <BrandMark :src="brandMark" class="size-8 shrink-0">
        <div class="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-xs font-semibold text-primary-foreground" aria-hidden="true">LD</div>
      </BrandMark>
      <span v-if="!collapsed" class="min-w-0 flex-1 truncate text-sm font-semibold" :title="brandName">{{ brandName }}</span>
      <slot name="header-actions" />
    </div>

    <nav class="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-3" :aria-label="english ? 'Store navigation' : '商家导航'">
      <template v-for="item in navigationItems" :key="item.to">
        <WarehouseNavigation
          v-if="item.to === '/warehouse'"
          :label="item.label"
          :collapsed="collapsed"
          @expand="$emit('expand')"
          @navigate="$emit('navigate')"
        />
        <RouterLink
          v-else
          :to="item.to"
          :title="collapsed ? item.label : undefined"
          :aria-label="collapsed ? item.label : undefined"
          class="flex min-h-10 items-center gap-3 border-l-2 border-transparent text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 aria-[current=page]:hover:bg-sidebar-accent"
          :class="collapsed ? 'justify-center' : 'px-3'"
          exact-active-class="border-l-sidebar-primary bg-sidebar-accent font-semibold text-sidebar-primary"
          @click="$emit('navigate')"
        >
          <component :is="item.icon" class="size-4 shrink-0" aria-hidden="true" />
          <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
        </RouterLink>
      </template>
    </nav>

    <div class="grid shrink-0 gap-1 border-t border-sidebar-border p-3">
      <Button type="button" aria-haspopup="dialog" :aria-label="profileLabel" :title="collapsed ? userLabel : profileLabel" @click="$emit('profile', $event)" variant="ghost" class="rounded-none" :size="collapsed ? 'icon' : 'default'" :class="!collapsed && 'w-full justify-start px-3'">
        <UserRound aria-hidden="true" />
        <span v-if="!collapsed" class="truncate">{{ userLabel }}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        class="rounded-none"
        :size="collapsed ? 'icon' : 'default'"
        :class="!collapsed && 'w-full justify-start px-3'"
        :aria-label="collapsed ? logoutLabel : undefined"
        :title="collapsed ? logoutLabel : undefined"
        :disabled="loggingOut"
        @click="$emit('logout')"
      >
        <LogOut aria-hidden="true" />
        <span v-if="!collapsed">{{ logoutLabel }}</span>
      </Button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { Button } from '@lingdian/console-ui/button'
import { BrandMark } from '@lingdian/console-ui/branding'
import { LogOut, UserRound } from '@lingdian/icons/web'
import { navigationItems as configuredNavigation } from '@/config/navigation'
import { useLocale } from '@/i18n/locale'
import { brandingImageUrl, platformBranding, selectedStoreBranding } from '@/services/branding'
import WarehouseNavigation from './WarehouseNavigation.vue'

const props = withDefaults(defineProps<{
  collapsed: boolean
  mobile?: boolean
  userLabel: string
  loggingOut: boolean
}>(), { mobile: false })

defineEmits<{ navigate: []; profile: [event: MouseEvent]; logout: []; expand: [] }>()

const { locale } = useLocale()
const english = computed(() => locale.value === 'en-US')
const branding = computed(() => selectedStoreBranding.value ?? platformBranding.value)
const brandName = computed(() => branding.value?.name ?? (english.value ? 'LingDian Console' : '零点管理后台'))
const brandMark = computed(() => brandingImageUrl(branding.value?.hasStoreIcon ? branding.value.iconUrl : branding.value?.logoUrl))
const englishLabels: Record<string, string> = {
  '/': 'Overview',
  '/pos': 'Point of sale',
  '/stores': 'Store settings',
  '/products': 'Products & menu',
  '/orders': 'Orders',
  '/warehouse': 'Inventory',
  '/analytics': 'Business analytics',
  '/settings': 'Settings',
  '/members': 'Members',
  '/marketing': 'Marketing',
  '/finance': 'Finance',
}
const navigationItems = computed(() => configuredNavigation.map((item) => ({
  ...item,
  label: english.value ? (englishLabels[item.to] ?? item.label) : item.label,
})))
const profileLabel = computed(() => english.value ? 'Profile' : '个人资料')
const logoutLabel = computed(() => english.value
  ? (props.loggingOut ? 'Signing out…' : 'Sign out')
  : (props.loggingOut ? '退出中…' : '退出登录'))
</script>
