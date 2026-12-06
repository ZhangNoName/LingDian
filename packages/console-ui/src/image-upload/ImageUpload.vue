<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { Trash2, Undo2, Upload, X } from '@lingdian/icons/web'
import { Button, IconButton } from '../button'
import { FileInput } from '../input'

const props = defineProps<{
  id?: string
  src?: string | null
  alt: string
  accept: string
  hint: string
  details?: { label: string; status: string }
  error?: string
  emptyLabel: string
  unavailableLabel: string
  chooseLabel: string
  replaceLabel: string
  action?: { kind: 'remove' | 'undo' | 'cancel'; label: string }
  disabled?: boolean
}>()
const emit = defineEmits<{ select: [file: File]; action: [] }>()
const input = useTemplateRef<InstanceType<typeof FileInput>>('input')
const trigger = useTemplateRef<InstanceType<typeof Button>>('trigger')
const hintId = useId()
const errorId = useId()
const broken = ref(false)
const dragging = ref(false)
const hasPreview = computed(() => !!props.src && !broken.value)
const actionIcons = { remove: Trash2, undo: Undo2, cancel: X }

watch(() => props.src, () => { broken.value = false })

function leave(event: DragEvent) {
  const target = event.currentTarget as HTMLElement
  if (!(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) dragging.value = false
}

function choose(files?: FileList | null) {
  dragging.value = false
  const file = files?.[0]
  input.value?.clear()
  if (file && !props.disabled) emit('select', file)
}

async function runAction() {
  emit('action')
  await nextTick()
  if (!props.action) trigger.value?.$el.focus()
}
</script>

<template>
  <div
    data-slot="image-upload"
    :role="details ? 'group' : undefined"
    :aria-label="details?.label"
    class="relative isolate rounded-lg"
    :class="[details
      ? 'flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 border border-dashed bg-muted/20 p-3.5'
      : ['image-preview grid aspect-square w-full max-w-68 place-items-center', hasPreview ? 'has-preview' : 'border border-dashed bg-muted/30'],
      !disabled && 'transition-colors has-[.upload-trigger:hover]:border-primary/60 has-[.upload-trigger:hover]:bg-primary/5',
      dragging && !disabled && 'border-primary bg-primary/10']"
    @dragover.prevent="dragging = !disabled"
    @dragleave="leave"
    @drop.prevent="choose($event.dataTransfer?.files)"
  >
    <Button ref="trigger" :id="id" type="button" variant="ghost"
      class="upload-trigger absolute inset-0 z-10 h-full w-full rounded-[inherit] p-0 hover:bg-transparent"
      :aria-label="src ? replaceLabel : chooseLabel" :title="src ? replaceLabel : chooseLabel"
      :aria-invalid="error ? true : undefined" :aria-describedby="error ? hintId + ' ' + errorId : hintId"
      :disabled="disabled" @click="input?.$el.click()" />
    <div :class="details ? 'flex min-w-0 flex-1 basis-48 items-center gap-3' : 'contents'">
      <div :class="details ? 'grid size-14 shrink-0 place-items-center overflow-hidden rounded-md border bg-background p-1.5' : 'contents'">
        <img v-if="hasPreview" :src="src ?? undefined" :alt="alt"
          :class="details ? 'size-full object-contain' : 'absolute inset-0 size-full object-contain'" @error="broken = true" />
        <Upload v-else-if="details" aria-hidden="true" class="size-5 text-muted-foreground" />
        <p v-else role="status" class="px-3 text-center text-sm text-muted-foreground">
          {{ broken ? unavailableLabel : emptyLabel }}
        </p>
      </div>
      <div v-if="details" class="grid min-w-0 gap-1">
        <span class="text-sm font-medium leading-tight">{{ details.label }}</span>
        <p role="status" class="break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {{ broken ? unavailableLabel : details.status }}
        </p>
        <p :id="hintId" class="text-xs text-muted-foreground">{{ hint }}</p>
      </div>
    </div>
    <div :class="details ? 'flex items-center gap-1.5' : 'image-actions pointer-events-none absolute end-2 top-2 z-20 flex gap-1.5'">
      <span aria-hidden="true" class="pointer-events-none inline-flex items-center gap-1.5 text-sm font-medium"
        :class="details ? 'text-primary' : 'rounded-md border bg-card p-1.5'">
        <Upload class="size-4" />
        <span v-if="details">{{ src ? replaceLabel : chooseLabel }}</span>
      </span>
      <IconButton v-if="action" :icon="actionIcons[action.kind]" :label="action.label"
        :disabled="disabled" variant="outline" class="pointer-events-auto relative z-20 bg-card" @click="runAction" />
    </div>
    <FileInput ref="input" :accept="accept" class="sr-only" :disabled="disabled"
      tabindex="-1" aria-hidden="true" @select="choose" />
    <span v-if="!details" :id="hintId" class="sr-only">{{ hint }}</span>
    <p v-if="error" :id="errorId" role="alert" class="basis-full text-sm text-destructive">{{ error }}</p>
  </div>
</template>

<style scoped>
@media (hover: hover) and (pointer: fine) {
  .image-preview.has-preview:not(:hover):not(:focus-within) .image-actions {
    opacity: 0;
    pointer-events: none;
  }
}
</style>
