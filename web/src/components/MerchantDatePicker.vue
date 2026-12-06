<script setup lang="ts">
import { DatePicker, DateRangePicker } from '@lingdian/console-ui/date-picker'
import { useLocale } from '@/i18n/locale'

defineProps<{ label: string; min?: string; max?: string; required?: boolean; disabled?: boolean; range?: boolean; maximumDays?: number }>()
const value = defineModel<string>({ required: true })
const end = defineModel<string>('end', { default: '' })
const { locale } = useLocale()
</script>

<template>
  <DateRangePicker v-if="range" v-model="value" v-model:end="end" :label="label" :locale="locale"
    :min="min" :max="max" :maximum-days="maximumDays" :required="required" :disabled="disabled" />
  <DatePicker v-else v-model="value" :label="label" :locale="locale" :min="min" :max="max" :required="required" :disabled="disabled" />
</template>
