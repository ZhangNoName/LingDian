<script setup lang="ts">
import { ref } from 'vue'
import { Button } from '@lingdian/console-ui/button'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@lingdian/console-ui/dialog'
import { usePrinterLocale } from '@/local-printer/messages'
import LocalPrinterPanel from './LocalPrinterPanel.vue'

defineProps<{ storeId: string; storeName: string }>()
const t = usePrinterLocale()
const open = ref(false)
const busy = ref(false)
</script>

<template>
  <Dialog :open="open" @update:open="value => { if (!busy) open = value }">
    <DialogTrigger as-child>
      <Button type="button" variant="outline" size="sm" class="console-card-trigger self-start">
        {{ t('settings') }}
      </Button>
    </DialogTrigger>
    <DialogContent class="h-[32rem] max-w-lg grid-rows-[auto_minmax(0,1fr)]" :close-label="t('close')" :close-disabled="busy">
      <DialogHeader class="min-w-0 pr-9 text-left">
        <DialogTitle>{{ t('settings') }}</DialogTitle>
        <DialogDescription class="break-words">{{ storeName }}</DialogDescription>
      </DialogHeader>
      <DialogBody class="gap-5">
        <LocalPrinterPanel :store-id="storeId" @busy="busy = $event" />
        <section class="border-t pt-4">
          <slot />
        </section>
      </DialogBody>
    </DialogContent>
  </Dialog>
</template>
