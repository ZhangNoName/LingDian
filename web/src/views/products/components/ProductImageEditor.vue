<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { ProductRecordContract } from '@lingdian/contracts'
import { ImageUpload } from '@lingdian/console-ui/image-upload'
import { apiUrl } from '@/config/api'
import { uploadMerchantImage, removeMerchantImage, productImageSource } from '@/services/product-images'
import { useImageLocale, type ImageKey } from '../image-locale'

const props = defineProps<{ storeId: string; product: ProductRecordContract; disabled: boolean }>()
const emit = defineEmits<{ dirty: [boolean] }>()
const { t } = useImageLocale()
const file = ref<File>()
const preview = ref('')
const removing = ref(false)
const error = ref<ImageKey>()
const current = computed(() => productImageSource(props.product.image_url, apiUrl('/'), window.location.href))
const source = computed(() => removing.value ? '' : preview.value || current.value)
const dirty = computed(() => !!file.value || removing.value)
const unavailable = computed(() => props.disabled || props.product.configuration_version === undefined)

watch(dirty, value => emit('dirty', value), { immediate: true })
const action = computed(() => {
  if (removing.value) return { kind: 'undo', label: t('keep') } as const
  if (file.value) return { kind: 'cancel', label: t('cancel') } as const
  if (props.product.image_url) return { kind: 'remove', label: t('remove') } as const
})

let requestId = ''
let requestVersion: number | undefined

function clear() {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = ''
  file.value = undefined
  removing.value = false
  error.value = undefined
  requestId = ''
  requestVersion = undefined
}

function choose(selected: File) {
  if (unavailable.value) return
  if (selected.size > 3 * 1024 * 1024) {
    error.value = 'imageTooLarge'
    return
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) {
    error.value = 'imageType'
    return
  }

  clear()
  file.value = selected
  preview.value = URL.createObjectURL(selected)
  requestId = crypto.randomUUID()
}

function changeSelection() {
  if (dirty.value) {
    clear()
    return
  }

  clear()
  removing.value = true
  requestId = crypto.randomUUID()
}

async function save(version: number) {
  if (!dirty.value) throw new Error('catalog.imageRequired')
  requestVersion ??= version
  const result = file.value
    ? await uploadMerchantImage(props.storeId, props.product.id, file.value, requestId, requestVersion)
    : await removeMerchantImage(props.storeId, props.product.id, requestId, requestVersion)
  clear()
  return result
}

onBeforeUnmount(() => {
  if (preview.value) URL.revokeObjectURL(preview.value)
  emit('dirty', false)
})
defineExpose({ save })
</script>

<template>
  <section class="grid min-w-0 gap-3">
    <h3 class="text-sm font-semibold">{{ t('title') }}</h3>
    <ImageUpload :src="source" :alt="t(file ? 'preview' : 'current')" accept="image/jpeg,image/png,image/webp"
      :choose-label="t('choose')" :replace-label="t('replace')" :unavailable-label="t('unavailable')"
      :empty-label="t(removing ? 'pendingRemoval' : 'empty')" :hint="t('hint')" :action="action"
      :disabled="unavailable" @select="choose" @action="changeSelection" />
    <p v-if="file" role="status" class="sr-only">{{ file.name }}</p>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ t(error) }}</p>
  </section>
</template>
