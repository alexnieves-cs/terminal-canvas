import { useEffect, useRef, useState } from 'react'
import { panelPath } from '@renderer/palette/panel-name'
import type { OneEngine } from '../contract'

/** M1132. What the prompt bar needs from the window: where the keyboard is, and a likely folder. */

/** After an await, the keyboard may be moved only if it is still on the button that was pressed, or on nothing: you may have gone on to write. */
export const keyboardIsFree = (from: Element): boolean => document.activeElement === from || document.activeElement === document.body || document.activeElement === null

/** The repository somebody most likely means: the one most of the canvas is already in. */
export function useLikelyFolder(engine: OneEngine, wanted: boolean): string | undefined {
  const [folder, setFolder] = useState<string>()
  const ref = useRef(engine)
  ref.current = engine
  useEffect(() => {
    if (!wanted) return undefined
    let gone = false
    void (async () => {
      const counts = new Map<string, number>()
      for (const p of ref.current.panelsRef.current) { const dir = panelPath(p); if (dir !== undefined) counts.set(dir, (counts.get(dir) ?? 0) + 1) }
      for (const [dir] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
        const root = await window.canvas.git.root(dir).catch(() => null)
        if (gone) return
        if (root !== null) { setFolder(root); return }
      }
    })()
    return () => { gone = true }
  }, [wanted])
  return folder
}
