<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { MONITORING_WINDOWS, type MonitoringSnapshot, type MonitoringWindow } from '@lingdian/contracts'
import { Alert } from '@lingdian/console-ui/alert'
import { Badge } from '@lingdian/console-ui/badge'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { Disclosure } from '@lingdian/console-ui/collapsible'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@lingdian/console-ui/table'
import { Refresh } from '@lingdian/icons/admin'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import PageError from '../../components/common/PageError.vue'
import { loadMonitoring } from '../../services/monitoring'
import { formatClock, formatCount, formatLatency, formatUpdatedAt, formatUptime } from './format'
import MonitoringTrend from './MonitoringTrend.vue'

const minutes = ref<MonitoringWindow>(15)
const snapshots = shallowRef<Partial<Record<MonitoringWindow, MonitoringSnapshot>>>({})
const snapshot = computed(() => snapshots.value[minutes.value])
const loading = ref(true)
const error = ref(false)
let active: AbortController | undefined
let interval: number | undefined

async function refresh() {
  active?.abort()
  const request = new AbortController()
  const range = minutes.value
  active = request
  loading.value = true
  const timeout = globalThis.setTimeout(() => request.abort(), 8_000)
  try {
    const data = await loadMonitoring(range, request.signal)
    if (active !== request) return
    snapshots.value = { ...snapshots.value, [range]: data }
    error.value = false
  } catch {
    if (active === request) error.value = true
  } finally {
    clearTimeout(timeout)
    if (active === request) {
      active = undefined
      loading.value = false
    }
  }
}

function refreshWhenVisible() {
  if (!document.hidden && !active) void refresh()
}

watch(minutes, () => {
  error.value = false
  void refresh()
})
onMounted(() => {
  void refresh()
  interval = window.setInterval(refreshWhenVisible, 15_000)
  document.addEventListener('visibilitychange', refreshWhenVisible)
})
onUnmounted(() => {
  active?.abort()
  active = undefined
  window.clearInterval(interval)
  document.removeEventListener('visibilitychange', refreshWhenVisible)
})

const requestTrend = computed(() => snapshot.value?.points.map((point) => ({
  minute: point.minute,
  value: point.requests,
  errors: point.serverErrors,
  label: `${formatCount(point.requests)} 次请求，${formatCount(point.serverErrors)} 次 5xx`,
})) ?? [])
const latencyTrend = computed(() => snapshot.value?.points.map((point) => ({
  minute: point.minute,
  value: point.p95Ms,
  label: formatLatency(point.p95Ms, point.p95Capped),
})) ?? [])

const summary = computed(() => {
  const data = snapshot.value
  if (!data) return []
  return [
    { label: '请求次数', value: formatCount(data.requests), detail: '所选时段内已完成的 API 请求' },
    { label: '5xx 错误率', value: data.requests ? `${(100 * data.serverErrors / data.requests).toFixed(2)}%` : '—',
      detail: `${formatCount(data.serverErrors)} 次服务端错误`, error: data.serverErrors > 0 },
    { label: 'P95 响应耗时', value: formatLatency(data.p95Ms, data.p95Capped), detail: '第 95 百分位估算值' },
    { label: '平均响应耗时', value: formatLatency(data.averageMs), detail: '所选时段内所有请求' },
  ]
})
const runtime = computed(() => {
  const data = snapshot.value?.runtime
  if (!data) return []
  return [
    { label: 'CPU 使用率', value: data.cpuPercent === null ? '采样中' : `${data.cpuPercent.toFixed(1)}%`, hint: '单核满载为 100%' },
    { label: '驻留内存', value: `${(data.rssBytes / 1_048_576).toFixed(1)} MiB` },
    { label: '运行时长', value: formatUptime(data.uptimeSeconds) },
  ]
})
</script>

<template>
  <section class="mx-auto grid w-full min-w-0 max-w-7xl gap-5">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div class="grid gap-1.5">
        <h1 class="text-2xl font-semibold">系统监控</h1>
        <div v-if="snapshot" class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge :variant="error || snapshot.observability?.stale ? 'warning' : 'success'">
            {{ error || snapshot.observability?.stale ? '数据暂未更新' : '采集中' }}
          </Badge>
          <span v-if="snapshot.observability">独立观测服务 · {{ snapshot.observability.project }} / {{ snapshot.observability.environment }}</span>
          <span>更新于 {{ formatUpdatedAt(new Date(snapshot.updatedAt)) }}</span>
          <span>每 15 秒刷新</span>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="时间范围" class="flex flex-wrap gap-1">
          <Button v-for="range in MONITORING_WINDOWS" :key="range" type="button" size="sm"
            :variant="minutes === range ? 'default' : 'outline'" :aria-pressed="minutes === range" @click="minutes = range">
            {{ range === 15 ? '最近 15 分钟' : '最近 1 小时' }}
          </Button>
        </div>
        <Button type="button" size="sm" variant="outline" :disabled="loading" @click="refresh">
          <Refresh aria-hidden="true" /> 刷新
        </Button>
      </div>
    </div>

    <PageError v-if="error && !snapshot" message="监控数据暂时无法读取。" @retry="refresh" />
    <ContentSkeleton v-else-if="!snapshot" label="正在读取监控数据…" layout="dashboard" />
    <template v-else>
      <Alert v-if="error" role="status">刷新失败，当前显示最近一次采集的数据。</Alert>
      <Alert v-else-if="snapshot.observability?.stale" role="status">观测服务暂未收到新的性能快照。</Alert>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card v-for="metric in summary" :key="metric.label" class="min-w-0 gap-1.5 p-4 sm:p-5">
          <h2 class="text-sm text-muted-foreground">{{ metric.label }}</h2>
          <p class="break-words text-2xl font-semibold tabular-nums" :class="{ 'text-destructive': metric.error }">{{ metric.value }}</p>
          <p class="text-xs text-muted-foreground">{{ metric.detail }}</p>
        </Card>
      </div>

      <div class="grid min-w-0 gap-3 lg:grid-cols-2">
        <MonitoringTrend title="每分钟请求量" :minutes="snapshot.minutes" :points="requestTrend" :format-axis="formatCount" show-errors />
        <MonitoringTrend title="每分钟 P95 响应耗时" :minutes="snapshot.minutes" :points="latencyTrend" :format-axis="formatLatency" />
      </div>

      <Disclosure class="border-b pb-1" trigger-class="text-sm text-muted-foreground">
        <template #label>逐分钟数据</template>
        <Table container-class="max-h-[min(20rem,55dvh)]" tabindex="0" role="region" aria-label="逐分钟数据">
          <TableHeader class="sticky top-0 bg-background">
            <TableRow>
              <TableHead scope="col">时间</TableHead>
              <TableHead scope="col" class="text-right">请求数</TableHead>
              <TableHead scope="col" class="text-right">5xx 次数</TableHead>
              <TableHead scope="col" class="text-right">P95 耗时</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="point in snapshot.points" :key="point.minute">
              <TableCell class="tabular-nums">{{ formatClock(new Date(point.minute)) }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ formatCount(point.requests) }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ formatCount(point.serverErrors) }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ formatLatency(point.p95Ms, point.p95Capped) }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Disclosure>

      <div class="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <Card class="min-w-0 gap-3 p-4 sm:p-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold">慢接口排行</h2>
            <Button as-child variant="outline" size="sm">
              <RouterLink to="/system/logs">查看系统日志</RouterLink>
            </Button>
          </div>
          <p v-if="!snapshot.slowRoutes.length" class="py-4 text-sm text-muted-foreground">所选时段暂无 API 请求</p>
          <Table v-else class="min-w-[27rem]" tabindex="0" role="region" aria-label="慢接口排行">
            <TableHeader>
              <TableRow>
                <TableHead scope="col">接口</TableHead>
                <TableHead scope="col" class="text-right">平均耗时</TableHead>
                <TableHead scope="col" class="text-right">请求数</TableHead>
                <TableHead scope="col" class="text-right">5xx 次数</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="route in snapshot.slowRoutes" :key="`${route.method} ${route.route}`">
                <TableCell class="whitespace-normal">
                  <code class="break-all text-xs">{{ route.method }} {{ route.route }}</code>
                </TableCell>
                <TableCell class="text-right tabular-nums">{{ formatLatency(route.averageMs) }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ formatCount(route.requests) }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ formatCount(route.serverErrors) }}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Card>
        <Card class="min-w-0 gap-3 p-4 sm:p-5">
          <h2 class="font-semibold">API 进程</h2>
          <dl class="grid grid-cols-3 gap-3 lg:grid-cols-1">
            <div v-for="metric in runtime" :key="metric.label" class="min-w-0">
              <dt class="text-xs text-muted-foreground">{{ metric.label }}</dt>
              <dd class="mt-1 break-words font-medium tabular-nums">{{ metric.value }}</dd>
              <dd v-if="metric.hint" class="text-xs text-muted-foreground">{{ metric.hint }}</dd>
            </div>
          </dl>
        </Card>
      </div>
      <p class="pb-2 text-xs text-muted-foreground">
        {{ snapshot.observability?.service ?? '当前 API 实例' }} · 自 {{ formatClock(new Date(snapshot.collectingSince)) }} 开始采集 · 按分钟统计
      </p>
    </template>
  </section>
</template>
