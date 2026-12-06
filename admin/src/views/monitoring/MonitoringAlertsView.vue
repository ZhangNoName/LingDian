<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import type { OperationalAlert, OperationalAlerts } from '@lingdian/contracts'
import { Alert } from '@lingdian/console-ui/alert'
import { Badge } from '@lingdian/console-ui/badge'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@lingdian/console-ui/table'
import { Refresh } from '@lingdian/icons/admin'
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { adminRequest } from '../../auth/api-client'
import PageError from '../../components/common/PageError.vue'
import { formatUptime } from './format'

const labels: Record<string, string> = {
  LingDianApiDown: 'API 不可用',
  LingDianApiHighErrorRate: 'API 错误率升高',
  LingDianApiHighLatency: 'API 响应延迟升高',
  LingDianErrorLogBurst: '错误日志突增',
  LingDianHostDiskSpaceLow: '主机磁盘空间不足',
}
const severity = { critical: '严重', warning: '警告', info: '提示', unknown: '未分级' } as const
const variants = { critical: 'destructive', warning: 'warning', info: 'info', unknown: 'secondary' } as const
const filters = { all: '全部', firing: '告警中', resolved: '已恢复' } as const
const selected = ref<keyof typeof filters>('all')
const data = shallowRef<OperationalAlerts>()
const loading = ref(true)
const failed = ref(false)
const refreshedAt = ref(Date.now())
const rows = computed(() => data.value?.configured ? data.value.items.filter((row) => selected.value === 'all' || row.status === selected.value) : [])
let active: AbortController | undefined
let timer: number | undefined

async function refresh() {
  if (active) return
  const request = new AbortController()
  active = request
  loading.value = true
  const timeout = window.setTimeout(() => request.abort(), 8_000)
  try {
    const result = await adminRequest<OperationalAlerts>('/admin/alerts', { signal: request.signal })
    if (active !== request) return
    data.value = result
    refreshedAt.value = Date.now()
    failed.value = false
  } catch {
    if (active === request) failed.value = true
  } finally {
    window.clearTimeout(timeout)
    if (active === request) {
      active = undefined
      loading.value = false
    }
  }
}

function refreshWhenVisible() {
  if (!document.hidden) void refresh()
}

onMounted(() => {
  void refresh()
  timer = window.setInterval(refreshWhenVisible, 30_000)
  document.addEventListener('visibilitychange', refreshWhenVisible)
})
onUnmounted(() => {
  active?.abort()
  active = undefined
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', refreshWhenVisible)
})

function duration(alert: OperationalAlert) {
  const end = alert.resolvedAt ? Date.parse(alert.resolvedAt) : refreshedAt.value
  return formatUptime(Math.floor(Math.max(0, end - Date.parse(alert.startedAt)) / 1_000))
}
</script>

<template>
  <section class="page-stack">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold">告警</h1>
        <p v-if="data?.configured" class="mt-1 text-sm text-muted-foreground">
          {{ data.project }} · {{ data.environment }} · 每 30 秒刷新
        </p>
      </div>
      <Button type="button" variant="outline" size="sm" :disabled="loading" @click="refresh">
        <Refresh aria-hidden="true" />刷新
      </Button>
    </div>
    <PageError v-if="failed && !data?.configured" message="告警暂时无法读取。" @retry="refresh" />
    <Alert v-else-if="failed" role="status">刷新失败，当前显示上次查询结果。</Alert>
    <ContentSkeleton v-if="!data && loading" label="正在读取告警…" />
    <Card v-if="data?.configured === false && !failed" class="gap-3 p-5">
      <p class="text-sm">独立观测服务尚未接入。</p>
    </Card>
    <Card v-if="data?.configured" class="min-w-0 gap-4 p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="font-semibold">告警记录</h2>
            <Badge :variant="data.active ? 'destructive' : 'secondary'">{{ data.active }} 条进行中</Badge>
          </div>
          <p class="mt-1 text-xs text-muted-foreground">显示进行中和最近 24 小时恢复的告警</p>
        </div>
        <div class="flex flex-wrap gap-1" role="group" aria-label="告警状态">
          <Button v-for="(label, key) in filters" :key="key" type="button" size="sm"
            :variant="selected === key ? 'default' : 'outline'" :aria-pressed="selected === key" @click="selected = key">{{ label }}</Button>
        </div>
      </div>
      <p v-if="!rows.length" class="py-4 text-sm text-muted-foreground">暂无符合条件的告警。</p>
      <Table v-else class="min-w-[37rem]" tabindex="0" role="region" aria-label="告警列表">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">告警</TableHead>
            <TableHead scope="col">状态</TableHead>
            <TableHead scope="col">开始时间</TableHead>
            <TableHead scope="col">恢复时间</TableHead>
            <TableHead scope="col">持续时长</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="row in rows" :key="row.fingerprint">
            <TableCell class="min-w-40 whitespace-normal">
              <div class="flex flex-wrap items-center gap-2">
                <Badge :variant="variants[row.severity]">{{ severity[row.severity] }}</Badge>
                <span class="break-all font-medium">{{ labels[row.name] ?? row.name }}</span>
              </div>
              <p v-if="row.target" class="mt-1 break-all text-xs text-muted-foreground">{{ row.target }}</p>
            </TableCell>
            <TableCell><Badge :variant="row.status === 'firing' ? 'warning' : 'success'">{{ filters[row.status] }}</Badge></TableCell>
            <TableCell class="tabular-nums">{{ new Date(row.startedAt).toLocaleString() }}</TableCell>
            <TableCell class="tabular-nums">{{ row.resolvedAt ? new Date(row.resolvedAt).toLocaleString() : '—' }}</TableCell>
            <TableCell class="tabular-nums">{{ duration(row) }}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <Button as-child size="sm" variant="outline" class="self-start">
        <RouterLink to="/system/monitoring">查看系统监控</RouterLink>
      </Button>
    </Card>
  </section>
</template>
