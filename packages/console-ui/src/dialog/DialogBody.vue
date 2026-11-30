<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '../utils'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>

<template>
  <div
    data-slot="dialog-body"
    tabindex="0"
    :class="cn('grid min-h-0 min-w-0 content-start gap-4 overflow-y-auto overscroll-contain', props.class)"
  >
    <slot />
  </div>
</template>
