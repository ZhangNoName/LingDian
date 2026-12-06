<script setup lang="ts">
import { parseDate } from '@internationalized/date'
import { computed, ref, useId } from 'vue'
import {
  RangeCalendarRoot, RangeCalendarHeading, RangeCalendarPrev, RangeCalendarNext,
  RangeCalendarGrid, RangeCalendarGridHead, RangeCalendarGridRow, RangeCalendarHeadCell,
  RangeCalendarGridBody, RangeCalendarCell, RangeCalendarCellTrigger, type DateRange,
} from 'reka-ui'
import { CalendarDays, ChevronLeftIcon as ChevronLeft, ChevronRight } from '@lingdian/icons/web'
import { IconButton } from '../button'
import { Input } from '../input'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '../popover'

const props = defineProps<{
  label: string; locale: string; required?: boolean; disabled?: boolean
  min?: string; max?: string; maximumDays?: number
}>()
const start = defineModel<string>({ required: true })
const end = defineModel<string>('end', { required: true })
const open = ref(false)
const field = ref<HTMLElement>()
const id = useId()
const en = computed(() => props.locale.startsWith('en'))
function date(text?: string) {
  if (!text) return
  try { return parseDate(text) } catch { return undefined }
}
const range = computed(() => ({ start: date(start.value), end: date(end.value) }))
function select(value: DateRange) {
  if (!value.start || !value.end) return
  start.value = value.start.toString()
  end.value = value.end.toString()
  open.value = false
}
function focusCalendar(event: Event) {
  if (document.activeElement instanceof HTMLInputElement && field.value?.contains(document.activeElement)) {
    event.preventDefault()
    return
  }
  const day = (event.target as HTMLElement).querySelector<HTMLElement>('[data-focused]')
  if (day) {
    event.preventDefault()
    day.focus({ preventScroll: true })
  }
}
</script>

<template>
  <div class="grid max-w-full gap-1.5">
    <label :for="id" class="text-xs text-muted-foreground">{{ label }}</label>
    <Popover v-model:open="open">
      <PopoverAnchor as-child>
        <div ref="field" role="group" :aria-label="label"
          class="flex h-9 max-w-full items-center gap-1 rounded-md border border-input bg-background px-2 shadow-xs focus-within:border-ring">
          <template v-for="side in ['start', 'end'] as const" :key="side">
            <span v-if="side === 'end'" class="text-muted-foreground" aria-hidden="true">–</span>
            <Input :id="side === 'start' ? id : undefined"
              :model-value="side === 'start' ? start : end"
              :aria-label="side === 'start' ? (en ? 'Start date' : '开始日期') : (en ? 'End date' : '结束日期')"
              placeholder="YYYY-MM-DD" pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}" maxlength="10"
              autocomplete="off" :required="required" :disabled="disabled"
              class="h-7 w-[10ch] rounded-sm border-0 px-0 text-center text-sm tabular-nums shadow-none focus-visible:ring-1"
              @update:model-value="value => side === 'start' ? start = String(value) : end = String(value)"
              @click="open = true" />
          </template>
          <PopoverTrigger as-child>
            <IconButton :icon="CalendarDays" :label="label" :disabled="disabled" size="icon-xs" />
          </PopoverTrigger>
        </div>
      </PopoverAnchor>
      <PopoverContent align="start" :aria-label="label"
        class="w-auto max-h-(--reka-popover-content-available-height) overflow-y-auto overscroll-contain p-3"
        @open-auto-focus="focusCalendar"
        @interact-outside="event => { if (field?.contains(event.target as Node)) event.preventDefault() }">
        <RangeCalendarRoot :key="start + '/' + end" v-slot="{ grid, weekDays, modelValue }"
          :default-value="range" :default-placeholder="range.start"
          :locale="locale" :calendar-label="label" :maximum-days="maximumDays" :min-value="date(min)" :max-value="date(max)"
          prevent-deselect fixed-weeks @update:model-value="select">
          <div class="mb-2 flex items-center justify-between">
            <RangeCalendarPrev as-child :aria-label="en ? 'Previous month' : '上个月'"><IconButton :icon="ChevronLeft" :label="en ? 'Previous month' : '上个月'" /></RangeCalendarPrev>
            <RangeCalendarHeading class="text-sm font-medium" />
            <RangeCalendarNext as-child :aria-label="en ? 'Next month' : '下个月'"><IconButton :icon="ChevronRight" :label="en ? 'Next month' : '下个月'" /></RangeCalendarNext>
          </div>
          <RangeCalendarGrid v-for="month in grid" :key="month.value.toString()">
            <RangeCalendarGridHead><RangeCalendarGridRow>
              <RangeCalendarHeadCell v-for="(day, index) in weekDays" :key="index" class="h-7 text-xs font-normal text-muted-foreground">{{ day }}</RangeCalendarHeadCell>
            </RangeCalendarGridRow></RangeCalendarGridHead>
            <RangeCalendarGridBody>
              <RangeCalendarGridRow v-for="week in month.rows" :key="week[0]?.toString()">
                <RangeCalendarCell v-for="day in week" :key="day.toString()" :date="day" class="p-0">
                  <RangeCalendarCellTrigger as="button" type="button" :day="day" :month="month.value"
                    class="size-8 rounded-md text-sm tabular-nums hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring data-outside-view:text-muted-foreground data-disabled:opacity-40 data-selected:bg-accent data-highlighted:bg-accent data-selection-start:bg-primary! data-selection-start:text-primary-foreground data-selection-end:bg-primary! data-selection-end:text-primary-foreground" />
                </RangeCalendarCell>
              </RangeCalendarGridRow>
            </RangeCalendarGridBody>
          </RangeCalendarGrid>
          <p aria-live="polite" class="mt-2 border-t pt-2 text-xs text-muted-foreground">
            {{ modelValue.start && !modelValue.end
              ? (en ? 'Select the end date' : '请选择结束日期')
              : (en ? 'Select the start date' : '请选择开始日期') }}
          </p>
        </RangeCalendarRoot>
      </PopoverContent>
    </Popover>
  </div>
</template>
