<script setup lang="ts">
import { ref, watch } from 'vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ src?: string | null }>()
const failed = ref(false)
watch(() => props.src, () => { failed.value = false })
</script>

<template>
  <img v-if="src && !failed" :key="src" v-bind="$attrs" :src="src" alt="" class="object-contain" @error="failed = true" />
  <slot v-else />
</template>
