export const formatCount = new Intl.NumberFormat('zh-CN').format
export const formatClock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format
export const formatUpdatedAt = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format

export function formatLatency(ms: number | null, capped = false) {
  if (ms === null) return '—'
  if (ms < 1_000) return `${formatCount(ms)} ms`
  return `${capped ? '≥ ' : ''}${(ms / 1_000).toLocaleString('zh-CN', { maximumFractionDigits: 2 })} s`
}

export function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor(seconds / 3_600) % 24
  const minutes = Math.floor(seconds / 60) % 60
  if (days) return `${days} 天 ${hours} 小时`
  if (hours) return `${hours} 小时 ${minutes} 分`
  return minutes ? `${minutes} 分钟` : `${seconds} 秒`
}
