<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { BRANDING_IMAGE_MAX_BYTES, BRANDING_IMAGE_TYPES } from '@lingdian/contracts'
import { BrandingImageField } from '@lingdian/console-ui/branding'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { computed, nextTick, ref, shallowRef } from 'vue'
import DataActionButton from '@/components/DataActionButton.vue'
import { useLocale } from '@/i18n/locale'
import { brandingImageUrl, loadStoreBranding, platformBranding, saveStoreIcon, selectedStoreBranding, storeBrandingLoadFailed } from '@/services/branding'

const props = defineProps<{ storeId: string; storeName: string }>()
const { locale } = useLocale()
const draft = shallowRef<File | null>()
const saving = ref(false)
const saved = ref(false)
const error = ref(false)
const text = computed(() => locale.value === 'en-US' ? {
  choose: 'Choose image',
  replace: 'Replace image',
  unavailable: 'Image could not be loaded',
  title: 'Store branding',
  icon: 'Website icon',
  loading: 'Loading store branding…',
  loadFailed: 'Could not load store branding.',
  saveFailed: 'Could not save the store icon. Try again or choose another image.',
  retry: 'Retry',
  save: 'Save changes',
  saving: 'Saving…',
  saved: 'Store icon updated.',
  hint: 'PNG, JPG or WebP, up to 3 MB.',
  fileError: 'Choose a PNG, JPG or WebP image up to 3 MB.',
  defaultLabel: 'Using the platform icon',
  currentLabel: 'Using the store icon',
  resetLabel: 'Use platform icon',
  undoLabel: 'Undo change',
} : {
  choose: '选择图片',
  replace: '更换图片',
  unavailable: '图片无法读取',
  title: '门店品牌',
  icon: '网站图标',
  loading: '正在读取门店品牌…',
  loadFailed: '无法读取门店品牌。',
  saveFailed: '无法保存门店图标，请重试或重新选图。',
  retry: '重试',
  save: '保存更改',
  saving: '正在保存…',
  saved: '门店图标已更新。',
  hint: 'PNG、JPG 或 WebP，最大 3 MB。',
  fileError: '请选择不超过 3 MB 的 PNG、JPG 或 WebP 图片。',
  defaultLabel: '使用平台图标',
  currentLabel: '使用门店自定义图标',
  resetLabel: '恢复平台图标',
  undoLabel: '撤销更改',
})
const iconUrl = computed(() => brandingImageUrl(selectedStoreBranding.value?.hasStoreIcon ? selectedStoreBranding.value.iconUrl : null))
const inheritedIconUrl = computed(() => {
  const current = selectedStoreBranding.value
  return brandingImageUrl(current?.hasStoreIcon ? platformBranding.value?.iconUrl : current?.iconUrl) ?? '/favicon.svg'
})

function edit(value: File | null | undefined) {
  if (saving.value) return
  draft.value = value
  saved.value = false
  error.value = false
  if (value) void save()
}

async function save(event?: SubmitEvent) {
  if (saving.value || draft.value === undefined) return
  saving.value = true
  error.value = false
  try {
    await saveStoreIcon(props.storeId, draft.value)
    draft.value = undefined
    saved.value = true
  } catch {
    error.value = true
  } finally {
    const restoreFocus = saved.value && event?.submitter === document.activeElement
    saving.value = false
    if (restoreFocus) {
      await nextTick()
      document.getElementById('store-brand-icon')?.focus()
    }
  }
}
</script>

<template>
  <Card class="min-w-0 gap-4 p-5">
    <div>
      <h2 class="font-semibold">{{ text.title }}</h2>
      <p class="mt-1 break-words text-sm text-muted-foreground">{{ storeName }}</p>
    </div>
    <div v-if="storeBrandingLoadFailed && !selectedStoreBranding">
      <p class="text-sm text-destructive" role="alert">{{ text.loadFailed }}</p>
      <DataActionButton action="refresh" class="mt-2" :label="text.retry" @click="loadStoreBranding(storeId)" />
    </div>
    <ContentSkeleton v-else-if="!selectedStoreBranding" :label="text.loading" layout="form" :count="2" class="max-w-xl" />
    <form v-else :aria-busy="saving" class="grid min-w-0 max-w-xl gap-3" @submit.prevent="save">
      <BrandingImageField id="store-brand-icon" :label="text.icon" :model-value="draft"
        :current-url="iconUrl" :fallback-url="inheritedIconUrl" :accept="BRANDING_IMAGE_TYPES" :max-bytes="BRANDING_IMAGE_MAX_BYTES"
        :choose-label="text.choose" :replace-label="text.replace" :unavailable-label="text.unavailable"
        :hint="text.hint" :file-error="text.fileError" :default-label="text.defaultLabel" :current-label="text.currentLabel"
        :reset-label="text.resetLabel" :undo-label="text.undoLabel" :disabled="saving" @update:model-value="edit" />
      <p v-if="error" class="text-sm text-destructive" role="alert">{{ text.saveFailed }}</p>
      <p v-if="saved" class="text-sm text-status-success-ink" role="status">{{ text.saved }}</p>
      <Button v-if="!saving && (draft === null || error)" type="submit" class="justify-self-end">
        {{ error ? text.retry : text.save }}
      </Button>
    </form>
  </Card>
</template>
