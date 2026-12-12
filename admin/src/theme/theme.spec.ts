import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createThemeController, THEME_STORAGE_KEY } from './theme'

describe('theme controller', () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.className = '' })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Reflect.deleteProperty(document, 'startViewTransition')
    document.body.replaceChildren()
  })

  it('persists an explicit dark theme and updates the root class', () => {
    const media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
    const theme = createThemeController(() => media as never)
    theme.setPreference('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('follows live system changes only in system mode', () => {
    let listener: ((event: { matches: boolean }) => void) | undefined
    const media = { matches: false, addEventListener: (_: string, value: typeof listener) => { listener = value }, removeEventListener: vi.fn() }
    const theme = createThemeController(() => media as never)
    theme.setPreference('system')
    listener?.({ matches: true })
    expect(theme.resolvedTheme.value).toBe('dark')
    theme.setPreference('light')
    listener?.({ matches: true })
    expect(theme.resolvedTheme.value).toBe('light')
  })

  function mockTransitions(reduced = false) {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
    const start = vi.fn((update: () => Promise<void>) => ({
      ready: Promise.resolve(),
      finished: Promise.resolve().then(update),
      skipTransition: vi.fn(),
    }))
    Object.defineProperty(document, 'startViewTransition', { value: start, configurable: true })
    const media = { matches: false, addEventListener: vi.fn() }
    const theme = createThemeController(() => media as never)
    return { theme, start, systemChange: media.addEventListener.mock.calls[0]![1] }
  }

  it('reveals actual color changes from the trigger to the farthest corner', async () => {
    const button = document.createElement('button')
    button.dataset.themeTrigger = ''
    document.body.append(button)
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(814, 20, 32, 32))
    const { theme, start, systemChange } = mockTransitions()
    const root = document.documentElement
    theme.setPreference('light')
    expect(start).not.toHaveBeenCalled()
    theme.setPreference('dark')
    expect(root.style.getPropertyValue('--theme-origin')).toBe('830px 36px')
    expect(root.style.getPropertyValue('--theme-radius')).toBe(`${Math.ceil(Math.hypot(830, innerHeight - 36))}px`)
    await start.mock.results[0]!.value.finished
    expect(root.dataset.themeReveal).toBeUndefined()
    expect(root.style.getPropertyValue('--theme-origin')).toBe('')
    theme.setPreference('system')
    await start.mock.results[1]!.value.finished
    expect(root.style.colorScheme).toBe('light')
    systemChange({ matches: true })
    await start.mock.results[2]!.value.finished
    expect(root.style.colorScheme).toBe('dark')
  })

  it('keeps the latest choice when a pending snapshot is skipped', async () => {
    const { theme, start } = mockTransitions()
    theme.setPreference('dark')
    theme.setPreference('light')
    const first = start.mock.results[0]!.value
    expect(first.skipTransition).toHaveBeenCalledOnce()
    await first.finished
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(document.documentElement.dataset.themeReveal).toBeUndefined()
  })

  it('respects reduced motion and applies the theme synchronously', () => {
    const { theme, start } = mockTransitions(true)
    theme.setPreference('dark')
    expect(start).not.toHaveBeenCalled()
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })

  it('still changes theme if the browser cannot start a snapshot', () => {
    const { theme, start } = mockTransitions()
    start.mockImplementationOnce(() => { throw new Error('Snapshot unavailable') })
    theme.setPreference('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(document.documentElement.dataset.themeReveal).toBeUndefined()
  })
})
