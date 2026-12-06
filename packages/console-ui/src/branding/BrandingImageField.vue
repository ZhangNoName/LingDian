<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ImageUpload } from '../image-upload'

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
  chooseLabel: string
  replaceLabel: string
  unavailableLabel: string
  fileError: string
  accept: readonly string[]
  maxBytes: number
  disabled?: boolean
}>()
const draft = defineModel<File | null>()
const preview = ref<string>()
const error = ref(false)
const previewUrl = computed(() => preview.value ?? (draft.value === null ? props.fallbackUrl : props.currentUrl || props.fallbackUrl))
const status = computed(() => draft.value?.name ?? (draft.value !== null && props.currentUrl ? props.currentLabel : props.defaultLabel))

const action = computed(() => {
  if (draft.value === null) return { kind: 'undo', label: props.undoLabel } as const
  if (draft.value) return { kind: 'cancel', label: props.undoLabel } as const
  if (props.currentUrl) return { kind: 'remove', label: props.resetLabel } as const
})

watch(draft, (file, _previous, onCleanup) => {
  preview.value = undefined
  if (file) {
    const url = URL.createObjectURL(file)
    preview.value = url
    onCleanup(() => URL.revokeObjectURL(url))
  }
}, { immediate: true })

function select(file: File) {
  error.value = !props.accept.includes(file.type) || file.size > props.maxBytes || !file.size
  draft.value = error.value ? undefined : file
}

function resetDraft() {
  error.value = false
  draft.value = draft.value === undefined ? null : undefined
}
</script>

<template>
  <ImageUpload :id="id" :src="previewUrl" :alt="label" :accept="accept.join(',')" :hint="hint"
    :details="{ label, status }" :error="error ? fileError : undefined"
    :choose-label="chooseLabel" :replace-label="replaceLabel" :unavailable-label="unavailableLabel"
    :empty-label="defaultLabel" :disabled="disabled" :action="action" @select="select" @action="resetDraft" />
</template>
