import { useSyncExternalStore, useLayoutEffect, useState, type RefObject } from 'react'
import type { EightTheme } from './palette'

const query = (q: string): { on: (l: () => void) => () => void; read: () => boolean } => {
  const list = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(q) : null
  return {
    on: (l) => { list?.addEventListener('change', l); return () => list?.removeEventListener('change', l) },
    read: () => list?.matches ?? false
  }
}
const reduced = query('(prefers-reduced-motion: reduce)')

/** Reduce Motion, live. CSS built on the `--z-t-*` tokens needs no help; this is for canvases and the Web Animations API. */
export function useStill(): boolean { return useSyncExternalStore(reduced.on, reduced.read, () => false) }
export const isStill = (): boolean => reduced.read()

/** The theme in force AT an element: its nearest forced `data-eight`, or the one stamped on :root. */
export function themeAt(el: Element | null): EightTheme {
  const forced = el?.closest('[data-eight="light"], [data-eight="dark"]')?.getAttribute('data-eight') ?? document.documentElement.dataset.theme
  return forced === 'dark' ? 'dark' : 'light'
}
export function useThemeAt(ref: RefObject<Element | null>): EightTheme {
  const [theme, setTheme] = useState<EightTheme>('light')
  useLayoutEffect(() => {
    const read = (): void => setTheme(themeAt(ref.current))
    read()
    const seen = new MutationObserver(read)
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const root = ref.current?.closest('[data-eight]')
    if (root) seen.observe(root, { attributes: true, attributeFilter: ['data-eight'] })
    return () => seen.disconnect()
  }, [ref])
  return theme
}
