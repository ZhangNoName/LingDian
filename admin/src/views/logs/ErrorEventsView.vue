<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import type { OperationalErrorGroups } from '@lingdian/contracts'
import { Alert } from '@lingdian/console-ui/alert'
import { Badge } from '@lingdian/console-ui/badge'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@lingdian/console-ui/table'
import { Refresh } from '@lingdian/icons/admin'
import { onMounted, ref, shallowRef } from 'vue'
import { adminRequest } from '../../auth/api-client'
import PageError from '../../components/common/PageError.vue'
import PageHeader from '../../components/common/PageHeader.vue'

const data = shallowRef<OperationalErrorGroups>()
const loading = ref(false)
const failed = ref(false)
const sourceLabels: Record<string, string> = { server: '服务端', 'admin-web': '平台后台', 'merchant-web': '商家端', miniapp: '小程序' }

async function refresh() {
  if (loading.value) return
  loading.value = true
  try {
    data.value = await adminRequest<OperationalErrorGroups>('/admin/error-events')
    failed.value = false
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <section class="page-stack">
    <PageHeader title="错误事件">
      <template #actions>
        <Button type="button" size="sm" variant="outline" :disabled="loading" @click="refresh">
          <Refresh aria-hidden="true" />刷新
        </Button>
      </template>
    </PageHeader>
    <PageError v-if="failed && !data?.configured" message="独立观测服务暂不可用。" @retry="refresh" />
    <Alert v-else-if="failed" role="status">刷新失败，当前显示上次查询结果。</Alert>
    <ContentSkeleton v-if="!data && loading" label="正在读取错误事件…" />
    <Card v-if="data?.configured === false && !failed" class="gap-3 p-5">
      <p class="text-sm">独立观测服务尚未接入。</p>
      <Button as-child variant="outline" class="self-start"><RouterLink to="/system/logs">查看系统日志</RouterLink></Button>
    </Card>
    <Card v-if="data?.configured" class="min-w-0 gap-4 p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-semibold">最近 24 小时</h2>
        <p class="break-all text-sm text-muted-foreground">{{ data.project }} · {{ data.environment }}</p>
      </div>
      <p v-if="!data.items.length" class="py-4 text-sm text-muted-foreground">最近 24 小时没有错误事件。</p>
      <Table v-else class="min-w-[41rem]" tabindex="0" role="region" aria-label="错误事件列表">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">事件</TableHead>
            <TableHead scope="col">来源</TableHead>
            <TableHead scope="col" class="text-right">次数</TableHead>
            <TableHead scope="col">最近发生</TableHead>
            <TableHead scope="col">日志</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="group in data.items" :key="group.groupId">
            <TableCell class="min-w-44 whitespace-normal">
              <div class="flex flex-wrap items-center gap-2">
                <Badge :variant="group.latest.level === 'WARN' ? 'warning' : 'destructive'">{{ group.latest.level }}</Badge>
                <span class="break-all font-medium">{{ group.latest.event }}</span>
              </div>
              <p v-if="group.latest.route || group.latest.errorType" class="mt-1 break-all text-xs text-muted-foreground">
                {{ group.latest.method }} {{ group.latest.route }} {{ group.latest.errorType }}
              </p>
            </TableCell>
            <TableCell>
              <div>{{ sourceLabels[group.latest.source] ?? group.latest.source }}</div>
              <p v-if="group.latest.release" class="text-xs text-muted-foreground">{{ group.latest.release }}</p>
            </TableCell>
            <TableCell class="text-right tabular-nums">{{ group.occurrences.toLocaleString() }}</TableCell>
            <TableCell class="tabular-nums">{{ new Date(group.lastSeen).toLocaleString() }}</TableCell>
            <TableCell>
              <Button v-if="group.latest.requestId" as-child size="sm" variant="link" class="px-0">
                <RouterLink :to="{ path: '/system/logs', query: { requestId: group.latest.requestId } }">查看日志</RouterLink>
              </Button>
              <span v-else class="text-muted-foreground">—</span>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Card>
  </section>
</template>
