<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@lingdian/console-ui/dialog'
import ChangePasswordForm from './ChangePasswordForm.vue'
import { useAccountLocale } from '@/i18n/account'

const { t } = useAccountLocale()
const route = useRoute()
const router = useRouter()
const open = computed(() => route.name === 'settings' && route.query.edit === 'password')
const busy = ref(false)
const formKey = ref(0)
watch(open, value => {
  if (value) {
    busy.value = false
    formKey.value++
  }
})
function close() {
  if (busy.value || !open.value) return
  void router.replace({ query: { ...route.query, edit: undefined }, hash: route.hash })
}
function restoreFocus(event: Event) {
  const trigger = document.querySelector<HTMLElement>('[data-password-trigger]')
  if (trigger) {
    event.preventDefault()
    trigger.focus({ preventScroll: true })
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="value => { if (!value) close() }">
    <DialogContent class="w-[calc(100vw-2rem)] max-w-md grid-rows-[auto_minmax(0,1fr)] gap-0 p-0"
      overlay-class="bg-black/40" :close-disabled="busy" :close-label="t('close')" @close-auto-focus="restoreFocus">
      <DialogHeader class="px-5 pt-5 pe-16 text-start">
        <DialogTitle>{{ t('changePassword') }}</DialogTitle>
        <DialogDescription>{{ t('changeHint') }}</DialogDescription>
      </DialogHeader>
      <ChangePasswordForm :key="formKey" dialog @busy="busy = $event" @cancel="close" />
    </DialogContent>
  </Dialog>
</template>
