<script setup lang="ts">
import type { IntegrationCapabilityContract, IntegrationProvider } from '@lingdian/contracts'
import { Badge } from '@lingdian/console-ui/badge'
import { Switch } from '@lingdian/console-ui/switch'
import { useSettingsLocale, type SettingsKey } from './messages'
import StoreConnectorDialog from './StoreConnectorDialog.vue'

defineProps<{ item: IntegrationCapabilityContract; storeName: string; title: string; changing?: IntegrationProvider }>()
const emit = defineEmits<{ toggle: [item: IntegrationCapabilityContract]; connected: [item: IntegrationCapabilityContract] }>()
const { t } = useSettingsLocale()
function reason(item: IntegrationCapabilityContract): SettingsKey {
  return item.reason_code === 'DEPLOYMENT_DISABLED'
    ? 'deploymentDisabled'
    : item.reason_code === 'NOT_CONFIGURED'
      ? 'notConfigured'
      : 'unavailable'
}
</script>

<template>
  <div class="flex min-w-0 flex-col items-stretch gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h4 v-if="item.provider === 'RECEIPT_PRINTER'" class="text-sm font-medium">{{ title }}</h4>
      <h3 v-else class="font-medium">{{ title }}</h3>
      <div class="flex flex-wrap items-center gap-3">
        <Badge :variant="changing === item.provider ? 'info' : item.available && item.enabled ? 'success' : 'secondary'">
          {{ t(changing === item.provider ? 'saving' : !item.available ? 'notAvailable' : item.enabled ? 'enabled' : 'disabled') }}
        </Badge>
        <Switch
          v-if="item.available"
          :model-value="item.enabled"
          :aria-label="title"
          :disabled="!!changing"
          @update:model-value="emit('toggle', item)"
        />
      </div>
    </div>
    <StoreConnectorDialog v-if="item.can_configure" :item="item" :title="title" :store-name="storeName"
      :disabled="!!changing" @connected="emit('connected', $event)" />
    <p v-else-if="!item.available" class="text-sm text-muted-foreground">{{ t(reason(item)) }}</p>
  </div>
</template>
