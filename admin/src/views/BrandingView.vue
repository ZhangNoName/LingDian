<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { BRANDING_IMAGE_MAX_BYTES, BRANDING_IMAGE_TYPES, BRANDING_NAME_MAX_LENGTH } from '@lingdian/contracts'
import { Alert } from '@lingdian/console-ui/alert'
import { BrandingImageField } from '@lingdian/console-ui/branding'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { Input } from '@lingdian/console-ui/input'
import { computed, onMounted, ref, shallowRef } from 'vue'
import PageError from '../components/common/PageError.vue'
import PageHeader from '../components/common/PageHeader.vue'
import { notifications } from '../components/ui/notifications'
import { brandingImageUrl, loadPlatformBranding, platformBranding, savePlatformBranding } from '../services/branding'

const name = ref('')
const logo = shallowRef<File | null>()
const icon = shallowRef<File | null>()
const loading = ref(true)
const ready = ref(false)
const saving = ref(false)
const error = ref('')
const dirty = computed(() => name.value.trim() !== (platformBranding.value?.name ?? '')
  || logo.value !== undefined || icon.value !== undefined)
const imageField = {
  chooseLabel: '选择图片',
  replaceLabel: '更换图片',
  unavailableLabel: '图片无法读取',
  accept: BRANDING_IMAGE_TYPES,
  maxBytes: BRANDING_IMAGE_MAX_BYTES,
  hint: 'PNG、JPG 或 WebP，最大 3 MB。',
  fileError: '请选择不超过 3 MB 的 PNG、JPG 或 WebP 图片。',
  defaultLabel: '使用默认图片',
  currentLabel: '已设置自定义图片',
  resetLabel: '恢复默认',
  undoLabel: '撤销更改',
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const config = await loadPlatformBranding()
    name.value = config.name ?? ''
    ready.value = true
  } catch {
    error.value = '无法读取品牌配置，请重试。'
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!dirty.value || saving.value) return
  saving.value = true
  error.value = ''
  try {
    const body = new FormData()
    if (name.value.trim() !== (platformBranding.value?.name ?? '')) body.set('name', name.value.trim())
    if (logo.value) body.set('logo', logo.value)
    else if (logo.value === null) body.set('removeLogo', 'true')
    if (icon.value) body.set('icon', icon.value)
    else if (icon.value === null) body.set('removeIcon', 'true')
    const config = await savePlatformBranding(body)
    name.value = config.name ?? ''
    logo.value = undefined
    icon.value = undefined
    notifications.success('品牌配置已保存')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '品牌配置保存失败，请重试。'
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page-stack">
    <PageHeader title="品牌配置" />
    <Card class="w-full max-w-xl gap-4 p-4 sm:p-6">
      <ContentSkeleton v-if="loading" label="正在读取品牌配置…" layout="form" :count="3" />
      <PageError v-else-if="!ready" :message="error" @retry="load" />
      <form v-else class="grid min-w-0 gap-5" @submit.prevent="save">
        <Alert v-if="error" role="alert">{{ error }}</Alert>
        <div class="grid gap-2">
          <label for="platform-brand-name" class="text-sm font-medium">品牌名称</label>
          <Input id="platform-brand-name" v-model="name" :maxlength="BRANDING_NAME_MAX_LENGTH" placeholder="留空使用默认名称" :disabled="saving" />
        </div>
        <BrandingImageField v-bind="imageField" id="platform-logo" v-model="logo" label="品牌 Logo"
          :current-url="brandingImageUrl(platformBranding?.logoUrl)" :disabled="saving" />
        <BrandingImageField v-bind="imageField" id="platform-icon" v-model="icon" label="网站图标"
          :current-url="brandingImageUrl(platformBranding?.iconUrl)" fallback-url="/favicon.svg" :disabled="saving" />
        <Button type="submit" class="justify-self-start" :disabled="saving || !dirty">
          {{ saving ? '正在保存…' : '保存更改' }}
        </Button>
      </form>
    </Card>
  </div>
</template>
