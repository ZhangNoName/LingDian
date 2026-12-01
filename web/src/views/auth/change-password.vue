<script setup lang="ts">
import AccountPanel from '@/components/account/AccountPanel.vue'
import ChangePasswordForm from '@/components/account/ChangePasswordForm.vue'
import { useAccountLocale } from '@/i18n/account'

const { t } = useAccountLocale()
</script>
<template>
  <AccountPanel :title="t('security')" :description="t('changeHint')">
    <p role="status" class="mb-5 border border-amber-200 p-3 text-sm">{{ t('forcedChange') }}</p>
    <ChangePasswordForm />
  </AccountPanel>
</template>
