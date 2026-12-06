<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@lingdian/console-ui/dialog'
import { Input } from '@lingdian/console-ui/input'
import { Button } from '@lingdian/console-ui/button'
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import DataActionButton from '@/components/DataActionButton.vue'
import { merchantSession } from '@/auth/session'
import { merchantAuthErrorKey } from '@/auth/user-message'
import { useAccountLocale, type AccountKey } from '@/i18n/account'

const props = defineProps<{ fallbackName: string }>()
const savedNickname = defineModel<string | null | undefined>('nickname')
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ closed: [event: Event]; saved: [] }>()
const { t } = useAccountLocale()
const id = useId()
function focusInput(event: Event) {
  if (loading.value) return
  event.preventDefault()
  document.getElementById(id + '-value')?.focus({ preventScroll: true })
}
const displayName = computed(() => savedNickname.value ?? props.fallbackName)
const nickname = ref('')
const loading = ref(false)
const loadFailed = ref(false)
const saving = ref(false)
const error = ref<AccountKey>()
const canSave = computed(() => !loading.value && !loadFailed.value && !saving.value && nickname.value.trim() !== displayName.value && nickname.value.trim().length > 0 && nickname.value.trim().length <= 32)
let mounted = true
onBeforeUnmount(() => { mounted = false })

async function load() {
  if (loading.value) return
  loading.value = true
  loadFailed.value = false
  try {
    const result = await merchantSession.getNickname()
    if (!mounted) return
    savedNickname.value = result.nickname
    if (open.value) nickname.value = result.nickname ?? props.fallbackName
  } catch {
    if (mounted) loadFailed.value = true
  } finally {
    if (mounted) loading.value = false
  }
}
watch(open, value => {
  if (value) {
    nickname.value = savedNickname.value === undefined ? '' : displayName.value
    error.value = undefined
    void load()
  }
}, { immediate: true })
onMounted(() => { if (!open.value) void load() })
function close() {
  if (!saving.value) open.value = false
}
async function save() {
  if (!canSave.value) return
  saving.value = true
  error.value = undefined
  try {
    const result = await merchantSession.updateNickname(nickname.value.trim())
    if (!mounted) return
    savedNickname.value = result.nickname
    open.value = false
    emit('saved')
  } catch (e) {
    error.value = merchantAuthErrorKey(e, 'nicknameFailed')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="value => { if (!value) close() }">
    <DialogContent class="w-[calc(100vw-2rem)] max-w-sm grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0"
      overlay-class="bg-black/40" :aria-describedby="undefined" @open-auto-focus="focusInput"
      :close-label="t('close')" :close-disabled="saving" @close-auto-focus="emit('closed', $event)">
      <DialogHeader class="px-5 pt-5 pe-16 text-start">
        <DialogTitle>{{ t('nicknameTitle') }}</DialogTitle>
      </DialogHeader>
      <DialogBody class="px-5 py-4">
        <ContentSkeleton v-if="loading" :label="t('loading')" layout="form" :count="1" />
        <form v-else :id="id" class="grid gap-2" @submit.prevent="save">
          <label :for="id + '-value'" class="sr-only">{{ t('nickname') }}</label>
          <div class="relative">
            <Input :id="id + '-value'" v-model="nickname" autocomplete="nickname" maxlength="32" required
              class="h-10 pe-16 shadow-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/15"
              :placeholder="t('nicknamePlaceholder')" :readonly="loadFailed" :disabled="saving" />
            <span aria-hidden="true" class="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs tabular-nums text-muted-foreground">
              {{ nickname.length }} / 32
            </span>
          </div>
          <div v-if="loadFailed" role="alert" class="flex items-center justify-between gap-2 text-sm text-destructive">
            {{ t('profileFailed') }} <DataActionButton action="refresh" :label="t('retry')" @click="load" />
          </div>
          <p v-else-if="error" role="alert" class="text-sm text-destructive">{{ t(error) }}</p>
        </form>
      </DialogBody>
      <DialogFooter class="flex-row! justify-end gap-2 border-t bg-muted/35 px-5 py-3">
        <Button type="button" variant="ghost" :disabled="saving" @click="close">{{ t('cancel') }}</Button>
        <Button type="submit" :form="id" :disabled="!canSave">{{ t(saving ? 'saving' : 'saveNickname') }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
