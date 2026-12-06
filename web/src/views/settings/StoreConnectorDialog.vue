<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { IntegrationCapabilityContract } from '@lingdian/contracts'
import { Button } from '@lingdian/console-ui/button'
import { Input } from '@lingdian/console-ui/input'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@lingdian/console-ui/dialog'
import { connectStoreIntegration } from '@/services/integrations'
import { useSettingsLocale } from './messages'

const props = defineProps<{ item: IntegrationCapabilityContract; storeName: string; title: string; disabled: boolean }>()
const emit = defineEmits<{ connected: [item: IntegrationCapabilityContract] }>()
const { t } = useSettingsLocale()
const formId = useId()
const open = ref(false)
const endpoint = ref('')
const secret = ref('')
const busy = ref(false)
const failed = ref(false)
const label = computed(() => t(props.item.connector_endpoint ? 'editConnector' : 'connect'))

function setOpen(value: boolean) {
  if (busy.value) return
  endpoint.value = value ? props.item.connector_endpoint ?? '' : ''
  secret.value = ''
  failed.value = false
  open.value = value
}

async function connect() {
  if (busy.value || props.disabled) return
  busy.value = true
  failed.value = false
  try {
    const updated = await connectStoreIntegration(props.item.store_id, props.item.provider, {
      endpoint: endpoint.value.trim(), signing_secret: secret.value,
    })
    if (updated.store_id !== props.item.store_id || updated.provider !== props.item.provider) throw Error('Unexpected store')
    secret.value = ''
    open.value = false
    emit('connected', updated)
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="setOpen">
    <DialogTrigger as-child>
      <Button type="button" variant="outline" size="sm" class="console-card-trigger self-start" :aria-label="title + ' · ' + label" :disabled="disabled">{{ label }}</Button>
    </DialogTrigger>
    <DialogContent class="max-w-md grid-rows-[auto_minmax(0,1fr)_auto]" :close-disabled="busy" :close-label="t('cancel')">
      <DialogHeader>
        <DialogTitle>{{ title }} · {{ label }}</DialogTitle>
        <DialogDescription>{{ storeName }} · {{ t('connectDescription') }}</DialogDescription>
      </DialogHeader>
      <DialogBody>
        <form :id="formId" class="grid gap-4" @submit.prevent="connect">
          <div class="grid gap-2">
            <label class="text-sm font-medium" :for="formId + '-url'">{{ t('endpoint') }}</label>
            <Input :id="formId + '-url'" v-model="endpoint" type="url" required pattern="https://.+" maxlength="2048"
              placeholder="https://connector.example.com/events" autocomplete="off" :disabled="busy" />
          </div>
          <div class="grid gap-2">
            <label class="text-sm font-medium" :for="formId + '-secret'">{{ t('signingSecret') }}</label>
            <Input :id="formId + '-secret'" v-model="secret" type="password" required minlength="32" maxlength="1024"
              autocomplete="new-password" :placeholder="t('secretHint')" :disabled="busy" />
          </div>
          <p v-if="failed" role="alert" class="text-sm text-destructive">{{ t('connectFailed') }}</p>
        </form>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" type="button" :disabled="busy" @click="setOpen(false)">{{ t('cancel') }}</Button>
        <Button type="submit" :form="formId" :disabled="busy">{{ t(busy ? 'connecting' : 'verifyConnect') }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
