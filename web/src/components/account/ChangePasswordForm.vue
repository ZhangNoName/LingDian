<script setup lang="ts">
import { Input } from '@lingdian/console-ui/input'
import { Button } from '@lingdian/console-ui/button'
import { computed, ref, useId, watch } from 'vue'
import { DialogBody, DialogFooter } from '@lingdian/console-ui/dialog'
import { useRouter } from 'vue-router'
import PasswordField from '@/components/account/PasswordField.vue'
import { merchantSession } from '@/auth/session'
import { merchantPasswordReplacementMinimum } from '@/auth/password-policy'
import { merchantAuthErrorKey } from '@/auth/user-message'
import { useAccountLocale, type AccountKey } from '@/i18n/account'
const { t } = useAccountLocale(),
  router = useRouter(),
  code = ref(''),
  password = ref(''),
  sending = ref(false),
  submitting = ref(false),
  message = ref<AccountKey>(),
  hasError = ref(false)
defineProps<{ dialog?: boolean }>()
const emit = defineEmits<{ cancel: []; busy: [value: boolean] }>()
const codeId = useId()
const busy = computed(() => sending.value || submitting.value)
const valid = computed(() => /^\d{6}$/.test(code.value) && password.value.length >= merchantPasswordReplacementMinimum && password.value.length <= 256)
watch(busy, value => emit('busy', value), { flush: 'sync' })
async function requestCode() {
  if (sending.value || submitting.value) return
  sending.value = true
  message.value = undefined
  try {
    await merchantSession.requestPasswordChangeCode()
    hasError.value = false
    message.value = 'codeSent'
  } catch (e) {
    hasError.value = true
    message.value = merchantAuthErrorKey(e, 'codeFailed')
  } finally {
    sending.value = false
  }
}
async function changePassword() {
  if (busy.value || !valid.value) return
  submitting.value = true
  message.value = undefined
  try {
    await merchantSession.changePassword(code.value, password.value)
    password.value = ''
    code.value = ''
    await router.replace({ name: 'login', query: { notice: 'password-changed' } })
  } catch (e) {
    hasError.value = true
    message.value = merchantAuthErrorKey(e, 'changeFailed')
  } finally {
    submitting.value = false
  }
}
</script>
<template>
  <form class="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto]" @submit.prevent="changePassword">
    <component :is="dialog ? DialogBody : 'div'" :class="dialog && 'px-5 py-4'">
      <fieldset :disabled="busy" class="grid min-w-0 gap-4">
        <div>
          <label :for="codeId" class="account-label">{{ t('code') }}</label>
          <div class="mt-2 flex min-w-0 gap-2">
            <Input :id="codeId" v-model.trim="code" class="h-10 min-w-0 flex-1" inputmode="numeric"
              autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required />
            <Button type="button" variant="outline" class="h-10" :disabled="busy" @click="requestCode">
              {{ t(sending ? 'sending' : 'sendCode') }}
            </Button>
          </div>
        </div>
        <div>
          <PasswordField v-model="password" :label="t('newPassword')" autocomplete="new-password"
            :minlength="merchantPasswordReplacementMinimum" :disabled="busy" />
          <p class="account-help mt-2">{{ t('passwordHint') }}</p>
        </div>
        <p v-if="message" class="account-status" :class="hasError ? 'text-destructive' : 'text-status-success-ink'"
          :role="hasError ? 'alert' : 'status'">{{ t(message) }}</p>
      </fieldset>
    </component>
    <component :is="dialog ? DialogFooter : 'div'" :class="dialog ? 'flex-row! justify-end gap-2 border-t bg-muted/35 px-5 py-3' : 'mt-5'">
      <Button v-if="dialog" type="button" variant="ghost" :disabled="busy" @click="emit('cancel')">{{ t('cancel') }}</Button>
      <Button type="submit" :disabled="busy || !valid">{{ t(submitting ? 'submitting' : 'changePassword') }}</Button>
    </component>
  </form>
</template>
<style scoped src="./account.css"></style>
