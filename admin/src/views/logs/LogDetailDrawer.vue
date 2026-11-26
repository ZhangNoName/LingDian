<script setup lang="ts">
import { Button } from '@lingdian/console-ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@lingdian/console-ui/dialog'
import type { SystemLogRecord } from '@lingdian/contracts'

defineProps<{ modelValue: boolean; log?: SystemLogRecord }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; related: [requestId: string] }>()
</script>

<template>
  <Dialog :open="modelValue" @update:open="emit('update:modelValue', $event)">
    <DialogContent side="right" class="flex flex-col overflow-hidden">
      <DialogHeader class="shrink-0 pr-10">
        <DialogTitle>日志详情</DialogTitle>
        <DialogDescription class="sr-only">查看系统日志的事件、请求和附加信息</DialogDescription>
      </DialogHeader>
      <div v-if="log" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" tabindex="0" role="region" aria-label="日志内容">
        <dl class="log-details">
          <dt>事件</dt><dd>{{ log.event }}</dd>
          <dt>消息</dt><dd>{{ log.message }}</dd>
          <dt>请求</dt><dd>{{ log.method || '—' }} {{ log.path || '' }}</dd>
          <dt>请求 ID</dt><dd>{{ log.requestId || '—' }}</dd>
          <dt>用户 ID</dt><dd>{{ log.userId || '—' }}</dd>
          <dt>详情</dt><dd><pre>{{ JSON.stringify(log.details, null, 2) }}</pre></dd>
        </dl>
      </div>
      <DialogFooter v-if="log?.requestId" class="shrink-0">
        <Button type="button" variant="outline" @click="emit('related', log.requestId)">查看同一请求的日志</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
