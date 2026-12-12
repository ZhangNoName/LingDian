const tokens = {
  primary: '--primary',
  muted: '--muted-foreground',
  danger: '--destructive',
  warning: '--state-warning-ink',
  grid: '--border',
  track: '--muted',
  surface: '--popover',
  text: '--popover-foreground',
}

export type ChartColors = Record<keyof typeof tokens, string>

// Resolve light-dark() and OKLCH in the browser before ECharts derives emphasis colors.
export function chartColors(host: HTMLElement): ChartColors {
  const probe = document.createElement('span')
  probe.style.cssText = 'position:absolute;visibility:hidden'
  host.append(probe)
  const style = getComputedStyle(probe)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  const colors = {} as ChartColors
  for (const key of Object.keys(tokens) as (keyof ChartColors)[]) {
    probe.style.color = `var(${tokens[key]})`
    const color = style.color
    if (!context || color.startsWith('rgb')) {
      colors[key] = color
      continue
    }
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = color
    context.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
    colors[key] = `rgba(${r},${g},${b},${a! / 255})`
  }
  probe.remove()
  return colors
}
