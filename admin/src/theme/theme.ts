import { nextTick, ref } from 'vue'
import './reveal.css'

export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'
export const THEME_STORAGE_KEY = 'lingdian-admin-theme'

type MediaFactory = () => MediaQueryList

function storedPreference(): ThemePreference {
  const value = localStorage.getItem(THEME_STORAGE_KEY)
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'
}

export function createThemeController(mediaFactory: MediaFactory = () => matchMedia('(prefers-color-scheme: dark)')) {
  const media = mediaFactory()
  const preference = ref<ThemePreference>(storedPreference())
  const root = document.documentElement
  const resolve = (dark: boolean) => preference.value === 'system' ? (dark ? 'dark' : 'light') : preference.value
  let target: ResolvedTheme = resolve(media.matches)
  const resolvedTheme = ref<ResolvedTheme>(target)
  let active: ViewTransition | undefined

  function apply() {
    resolvedTheme.value = target
    root.classList.toggle('dark', target === 'dark')
    root.classList.toggle('light', target === 'light')
    root.style.colorScheme = target
  }

  function clearReveal() {
    active = undefined
    delete root.dataset.themeReveal
    root.style.removeProperty('--theme-origin')
    root.style.removeProperty('--theme-radius')
  }

  function change(next: ResolvedTheme) {
    if (next === target) return
    target = next
    if (active) {
      active.skipTransition()
      clearReveal()
    }
    if (next === resolvedTheme.value) return
    if (!document.startViewTransition || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply()
      return
    }

    // The menu is portalled. Anchor both keyboard and pointer selections to its trigger.
    const button = document.querySelector('[data-theme-trigger]')?.getBoundingClientRect()
    const x = button?.width ? button.left + button.width / 2 : window.innerWidth / 2
    const y = button?.height ? button.top + button.height / 2 : window.innerHeight / 2
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
    root.style.setProperty('--theme-origin', `${x}px ${y}px`)
    root.style.setProperty('--theme-radius', `${Math.ceil(radius)}px`)
    root.dataset.themeReveal = ''
    try {
      const transition = document.startViewTransition(() => {
        // A skipped transition can still run its callback. Always apply the latest choice.
        apply()
        return nextTick()
      })
      active = transition
      const finish = () => {
        if (active !== transition) return
        clearReveal()
        if (resolvedTheme.value !== target) apply()
      }
      void transition.ready.catch(() => { /* Skipped transitions still settle finished. */ })
      void transition.finished.then(finish, finish)
    } catch {
      clearReveal()
      apply()
    }
  }

  function setPreference(value: ThemePreference) {
    preference.value = value
    localStorage.setItem(THEME_STORAGE_KEY, value)
    change(resolve(media.matches))
  }

  media.addEventListener('change', event => change(resolve(event.matches)))
  apply()
  return { preference, resolvedTheme, setPreference }
}

let themeController: ReturnType<typeof createThemeController> | undefined
export function useTheme() {
  themeController ??= createThemeController()
  return themeController
}
