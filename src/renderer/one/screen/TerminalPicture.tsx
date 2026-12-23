import { useEffect, useRef, type JSX } from 'react'
import { useThemeAt } from '@renderer/eight'
import type { Registry } from '@renderer/session/session-registry'
import { useSeen, PACE } from './agent'
import { mostRows, paint } from './paint'

/** A terminal keeps its own paper and ink: the program chose its colours against them. */
export function paperOf(registry: Registry, panelId: string): { ground: string; ink: string } {
  const theme = registry.get(panelId)?.handle.options()['theme'] as { background?: string; foreground?: string } | undefined
  return { ground: theme?.background ?? '#ffffff', ink: theme?.foreground ?? '#1f2430' }
}

/**
 * M1121. A terminal's screen as a picture, for every size but the full one. It
 * reads the buffer xterm keeps anyway, so thirty of these need no terminal, no
 * WebGL context and no resize. Drawn again only when output came, at most every
 * `PACE`, and not at all while nobody can see it.
 */
export function TerminalPicture({ registry, panelId, live, label }: { registry: Registry; panelId: string; live: boolean; label: string }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null)
  const seen = useSeen(canvas)
  const theme = useThemeAt(canvas)
  const pace = live ? PACE.live : PACE.still

  useEffect(() => {
    const el = canvas.current
    if (el === null || !seen) return undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const draw = (): void => {
      timer = undefined
      // Layout sizes: the camera scales this box, and a rect on screen would shrink the letters twice.
      const box = { width: el.clientWidth, height: el.clientHeight }
      const handle = registry.get(panelId)?.handle
      if (handle === undefined || box.width === 0 || box.height === 0) return
      const picture = handle.picture(mostRows(box))
      if (picture === null) return
      paint(el, box, picture, { font: getComputedStyle(el).fontFamily, ...paperOf(registry, panelId) })
    }
    const soon = (): void => { timer ??= setTimeout(draw, pace) }
    draw()
    // The terminals take a new theme in the same moment as the page, in no promised order.
    const again = setTimeout(draw, 60)
    const off = registry.onOutput(panelId, soon)
    const sized = new ResizeObserver(() => { clearTimeout(timer); draw() })
    sized.observe(el)
    return () => { off(); sized.disconnect(); clearTimeout(timer); clearTimeout(again) }
  }, [registry, panelId, pace, seen, theme])

  return <canvas ref={canvas} className="zv-picture" role="img" aria-label={label} />
}
