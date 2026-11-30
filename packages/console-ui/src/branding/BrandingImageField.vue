<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { Button } from '../button'
import { FileInput } from '../input'
import BrandMark from './BrandMark.vue'

const props = defineProps<{
  id: string
  label: string
  currentUrl?: string | null
  fallbackUrl?: string | null
  defaultLabel: string
  currentLabel: string
  resetLabel: string
  undoLabel: string
  hint: string
  fileError: string
  accept: readonly string[]
  maxBytes: number
  disabled?: boolean
}>()
const draft = defineModel<File | null>()
const input = useTemplateRef<InstanceType<typeof FileInput>>('file')
const preview = ref<string>()
const error = ref(false)
const previewUrl = computed(() => preview.value ?? (draft.value === null ? props.fallbackUrl : props.currentUrl || props.fallbackUrl))
const status = computed(() => draft.value?.name ?? (draft.value !== null && props.currentUrl ? props.currentLabel : props.defaultLabel))

watch(draft, (file, _previous, onCleanup) => {
  preview.value = undefined
  if (file) {
    const url = URL.createObjectURL(file)
    preview.value = url
    onCleanup(() => URL.revokeObjectURL(url))
  }
})

function select(files: FileList) {
  const file = files[0]
  input.value?.clear()
  if (!file) return
  error.value = !props.accept.includes(file.type) || file.size > props.maxBytes || !file.size
  draft.value = error.value ? undefined : file
}

function resetDraft() {
  error.value = false
  draft.value = draft.value === undefined ? null : undefined
}
</script>

<template>
  <div class="grid min-w-0 gap-2">
    <label :for="id" class="text-sm font-medium">{{ label }}</label>
    <div class="flex min-w-0 flex-wrap items-center gap-3">
      <div class="grid size-12 shrink-0 place-items-center rounded-md border bg-muted" aria-hidden="true">
        <BrandMark :src="previewUrl" class="size-10">
          <span class="text-xs text-muted-foreground">—</span>
        </BrandMark>
      </div>
      <div class="min-w-0 flex-1 basis-44">
        <FileInput :id="id" ref="file" :accept="accept.join(',')" :disabled="disabled" :aria-describedby="`${id}-hint`"
          :aria-invalid="error || undefined" @select="select" />
      </div>
      <Button v-if="draft !== undefined || currentUrl" type="button" size="sm" variant="outline" :disabled="disabled"
        @click="resetDraft">
        {{ draft === undefined ? resetLabel : undoLabel }}
      </Button>
    </div>
    <p class="break-all text-sm text-muted-foreground" role="status">{{ status }}</p>
    <p :id="`${id}-hint`" class="text-xs text-muted-foreground">{{ hint }}</p>
    <p v-if="error" class="text-sm text-destructive" role="alert">{{ fileError }}</p>
  </div>
</template>
