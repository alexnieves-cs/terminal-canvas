import { useEffect, useRef, useState } from 'react'
import { panelPath } from '@renderer/palette/panel-name'
import type { OneEngine } from '../contract'
import { likelyRepository } from './folder'

/** M1132. What the prompt bar needs from the window: where the keyboard is, and a likely folder. */

/** After an await, the keyboard may be moved only if it is still on the button that was pressed, or on nothing: you may have gone on to write. */
export const keyboardIsFree = (from: Element): boolean => document.activeElement === from || document.activeElement === document.body || document.activeElement === null

/** The repository somebody most likely means: the one last worked in, or else the one most of the canvas is already in. */
export function useLikelyFolder(engine: OneEngine, wanted: boolean, last: string | undefined): string | undefined {
  const [folder, setFolder] = useState<string>()
  const ref = useRef(engine)
  ref.current = engine
  useEffect(() => {
    if (!wanted) return undefined
    let gone = false
    const dirs = last !== undefined ? [last] : ref.current.panelsRef.current.flatMap((p) => panelPath(p) ?? [])
    void likelyRepository(dirs, (d) => window.canvas.git.root(d), () => window.canvas.worktree.list()).then((root) => { if (!gone && root !== undefined) setFolder(root) })
    return () => { gone = true }
  }, [wanted, last])
  return folder
}
