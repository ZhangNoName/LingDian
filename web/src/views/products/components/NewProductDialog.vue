<script setup lang="ts">
import { ref, useId } from 'vue'
import { Button } from '@lingdian/console-ui/button'
import type { ProductRecordContract } from '@lingdian/contracts'
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@lingdian/console-ui/dialog'
import ProductDetailsForm from './ProductDetailsForm.vue'
import { useCatalogLocale } from '../catalog-management-locale'
defineProps<{ open: boolean; storeId: string }>()
const emit = defineEmits<{ 'update:open': [boolean]; saved: [ProductRecordContract] }>(),
  busy = ref(false),
  { t } = useCatalogLocale()
const formId = useId()
const editor = ref<InstanceType<typeof ProductDetailsForm>>()
function close(open: boolean) {
  if (!busy.value) emit('update:open', open)
}
</script>
<template>
  <Dialog :open="open" @update:open="close">
    <DialogContent class="max-h-[92dvh] max-w-2xl grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden" :close-label="t('close')" :close-disabled="busy" :aria-describedby="undefined">
      <DialogHeader class="min-w-0 pe-10">
        <DialogTitle>{{ t('newProduct') }}</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <ProductDetailsForm v-if="open" :id="formId" ref="editor" :store-id="storeId" @busy="busy = $event" @saved="$emit('saved', $event)" />
      </DialogBody>
      <div class="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" :disabled="busy" @click="close(false)">{{ t('cancel') }}</Button>
        <Button type="submit" :form="formId" :disabled="busy || editor?.loading">{{ t(busy ? 'saving' : 'saveDraft') }}</Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
