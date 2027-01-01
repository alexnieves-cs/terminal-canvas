import { useLayoutEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { ComingAt } from './Depth'

/**
 * M1221. A long list of lines with only what is in view on the page. Every row
 * has a height that is known without drawing it, so five thousand cost what
 * fifty do. Rows carry `data-at`, so a card that opens keeps your place.
 */
export interface LinesProps {
  count: number
  heightOf: (i: number) => number
  keyOf: (i: number) => string
  draw: (i: number) => ReactNode
  /** The longest line, in letters: what scrolls sideways is known before it is drawn. */
  wide: number
  at: ComingAt | null
  label: string
  /** Stays at the top, over the rows, told which one it is over. It may move the list. */
  head?: (first: number, to: (i: number) => void) => ReactNode
  headHeight?: number
}
const SPARE = 12

export function Lines({ count, heightOf, keyOf, draw, wide, at, label, head, headHeight = 0 }: LinesProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const tops = useMemo(() => { const t = new Float64Array(count + 1); for (let i = 0; i < count; i += 1) t[i + 1] = (t[i] ?? 0) + heightOf(i); return t }, [count, heightOf])
  const [view, setView] = useState({ top: 0, height: 480 })
  const find = (y: number): number => { let lo = 0, hi = count - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if ((tops[mid] ?? 0) <= y) lo = mid; else hi = mid - 1 } return Math.max(0, lo) }
  const total = tops[count] ?? 0

  const read = (): void => { const el = box.current; if (el !== null) setView((v) => (v.top === el.scrollTop && v.height === el.clientHeight ? v : { top: el.scrollTop, height: el.clientHeight })) }
  const came = useRef(at)
  useLayoutEffect(() => {
    const el = box.current, to = came.current
    if (el === null) return undefined
    if (to !== null) for (let i = 0; i < count; i += 1) if (keyOf(i) === to.key) { el.scrollTop = (tops[i] ?? 0) - to.y + heightOf(i) / 2; break }
    came.current = null
    read()
    const seen = new ResizeObserver(read)
    seen.observe(el)
    return () => seen.disconnect()
  }, [])

  const first = find(view.top), from = Math.max(0, first - SPARE), until = Math.min(count, find(view.top + view.height) + 1 + SPARE)
  const rows: ReactNode[] = []
  for (let i = from; i < until; i += 1) rows.push(<div key={keyOf(i)} data-at={keyOf(i)} className="zd-row" style={{ height: heightOf(i) }}>{draw(i)}</div>)
  const goTo = (i: number): void => { const el = box.current; if (el !== null) { el.scrollTop = tops[i] ?? 0; read() } }
  return (
    <div ref={box} className="zd-lines" tabIndex={0} role="region" aria-label={label} onScroll={(e) => { if (e.target === e.currentTarget) flushSync(read) }}>
      {/* Drawn in the frame it scrolled in, or a quick hand sees past the last row there is. */}
      {head !== undefined && <div className="zd-lines__head" style={{ height: headHeight }}>{head(first, goTo)}</div>}
      <div className="zd-lines__all" style={{ height: total, marginTop: -headHeight, minWidth: `calc(${Math.min(wide, 4000)}ch + 116px)` }}><div style={{ transform: `translateY(${tops[from] ?? 0}px)` }}>{rows}</div></div>
    </div>
  )
}
