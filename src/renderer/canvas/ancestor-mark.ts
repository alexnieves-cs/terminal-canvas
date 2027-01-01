import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * M940. A THING ON SCREEN MARKS ITS ANCESTOR, so the stylesheet can ask the
 * ancestor instead of asking `:has()`.
 *
 * `.shell:has(.board-pane)` reads well and is not cheap: with a `:has()` whose
 * subject is high in the page, the browser re-checks that ancestor and
 * restyles what it reaches whenever ANY node is added or removed below it.
 * A terminal adds and removes nodes on every line it prints and the camera
 * moves them on every frame, so thirty panels restyled about half the page
 * per frame (docs/build-log/m940-thirty-live-panels.md has the numbers). One
 * such rule left behind is enough to keep the whole cost.
 *
 * So the element that `:has()` was looking for says so itself. The mark is
 * written in the same commit that mounts (or changes) the element, before the
 * browser paints, and taken away in the commit that removes it: what the
 * stylesheet sees never lags the DOM by a frame. Marks are counted per
 * ancestor, because two menus or two selected shapes hold the same one.
 *
 * React never writes these attributes itself. Do not also spell one of them in
 * the ancestor's JSX, or a render would clear it under a holder.
 */
const holders = new WeakMap<Element, Map<string, number>>()

export function holdMark(host: Element, name: string): () => void {
  const counts = holders.get(host) ?? new Map<string, number>()
  holders.set(host, counts)
  const before = counts.get(name) ?? 0
  counts.set(name, before + 1)
  if (before === 0) host.setAttribute(name, '')
  let held = true
  return () => {
    if (!held) return
    held = false
    const left = (counts.get(name) ?? 1) - 1
    counts.set(name, left)
    if (left === 0) host.removeAttribute(name)
  }
}

export interface AncestorMark {
  readonly name: `data-${string}`
  readonly host: (el: Element) => Element | null
}

/** Every mark, with the ancestor that carries it. The stylesheet's half is keyed on these names. */
export const MARKS = {
  /** The Board list is in the navigator, which needs a wider column. */
  boardShown: { name: 'data-board-shown', host: (el) => el.closest('.shell') },
  /** Nothing is placed yet: the launcher or the blank-canvas card is up. */
  blankCanvas: { name: 'data-blank-canvas', host: (el) => el.closest('.shell') },
  /** A menu is open INSIDE the world. One opened beside it (the shell's, the right-click menu) marks nothing. */
  worldMenu: { name: 'data-world-menu', host: (el) => el.closest('.world')?.closest('.canvas') ?? null },
  /** The right-click menu is open. */
  contextOpen: { name: 'data-context-open', host: (el) => el.closest('.canvas') },
  /** A flowchart shape is selected, so its ports are out. */
  shapeSelected: { name: 'data-shape-selected', host: (el) => el.closest('.world') },
  /** M1277. A web page is open in it, so it is never left out of the page whole (theme.css). */
  webPage: { name: 'data-web-page', host: (el) => el.closest('.app') }
} as const satisfies Record<string, AncestorMark>

/** M1277. For an element put in by hand (a `<webview>`): marks from `inside`, before it is there, until called. */
export function markFrom(inside: Element, mark: AncestorMark): () => void {
  const host = mark.host(inside)
  return host === null ? () => {} : holdMark(host, mark.name)
}

/**
 * A ref for the element, marking its ancestor while the element is mounted and
 * `on` is true. Stable for the component's life, and safe to be handed the
 * same node twice (MotionSurface does that).
 */
export function useAncestorMark(mark: AncestorMark, on = true): (el: Element | null) => void {
  const node = useRef<Element | null>(null)
  const release = useRef<(() => void) | null>(null)
  const wanted = useRef(on)
  wanted.current = on
  const sync = useCallback(() => {
    const host = wanted.current && node.current !== null ? mark.host(node.current) : null
    if (host === null) { release.current?.(); release.current = null }
    else if (release.current === null) release.current = holdMark(host, mark.name)
  }, [mark])
  useLayoutEffect(sync, [sync, on])
  return useCallback((el: Element | null) => {
    if (el === node.current) return
    release.current?.()
    release.current = null
    node.current = el
    sync()
  }, [sync])
}
