import { useCallback, type MouseEvent as ReactMouseEvent, type Dispatch, type SetStateAction, type RefObject } from 'react'

/**
 * The two drags that set the inspector's and the navigator's width.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseColumnResizeDeps {
  inspectorWidth: number
  navWidth: number
  setInspectorWidth: Dispatch<SetStateAction<number>>
  setNavWidth: Dispatch<SetStateAction<number>>
  shellRef: RefObject<HTMLDivElement | null>
}

export function useColumnResize(deps: UseColumnResizeDeps) {
  const {
    inspectorWidth, navWidth, setInspectorWidth, setNavWidth, shellRef
  } = deps
  // (this redesign) THE DRAG. Imperative, on `shellRef` directly — never React state per
  // mousemove — for the same reason `applyDrag`'s own doc comment gives for
  // panel dragging: recomputing from a per-frame delta through a re-render
  // is the path that drifts and stutters. The CSS var IS the resize; commit
  // to the setting only once, on mouseup, clamped to the schema's own bounds.
  const onInspectorResizeDown = useCallback((event: ReactMouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    const shell = shellRef.current
    if (shell === null) return
    const startX = event.clientX
    const startWidth = inspectorWidth
    const min = 220, max = 480
    // `MouseEvent` alone resolves to React's `MouseEvent<T>` in this file
    // (imported for JSX handler props above) — `globalThis.MouseEvent` is
    // the real DOM type a `document.addEventListener` callback receives.
    const onMove = (e: globalThis.MouseEvent): void => {
      // The inspector sits on the RIGHT edge, so dragging left (negative dx) widens it.
      const next = Math.min(max, Math.max(min, startWidth - (e.clientX - startX)))
      shell.style.setProperty('--shell-ctx-w', `${next}px`)
    }
    const onUp = (e: globalThis.MouseEvent): void => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      const next = Math.min(max, Math.max(min, startWidth - (e.clientX - startX)))
      setInspectorWidth(next)
      void window.canvas.settings.set('shell.inspectorWidth', next)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [inspectorWidth])
  // M279. The navigator's handle: on its RIGHT edge, so dragging right widens.
  const onNavResizeDown = useCallback((event: ReactMouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    const shell = shellRef.current
    if (shell === null) return
    const startX = event.clientX
    const startWidth = navWidth
    const min = 300, max = 480
    const onMove = (e: globalThis.MouseEvent): void => {
      const next = Math.min(max, Math.max(min, startWidth + (e.clientX - startX)))
      shell.style.setProperty('--shell-nav-w', `${next}px`)
    }
    const onUp = (e: globalThis.MouseEvent): void => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      const next = Math.min(max, Math.max(min, startWidth + (e.clientX - startX)))
      setNavWidth(next)
      void window.canvas.settings.set('shell.navWidth', next)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [navWidth])

  return { onInspectorResizeDown, onNavResizeDown }
}
