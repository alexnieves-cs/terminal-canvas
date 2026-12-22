import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { webglAvailable } from '@renderer/webgl-probe'
import { prefersReducedMotion } from '@renderer/canvas/useViewport'
import type { MovementBackProps } from './MovementBack'
import { setTurned } from './turn-toggle'

/**
 * M920. Where the back of the window stands in for its front.
 *
 * The front is NEVER unmounted, resized or hidden with display:none. It stays
 * the size it was, `inert`, and is turned by a transform (MovementView) or
 * covered (the flat list). Every xterm keeps its rows and columns, so no agent
 * is sent a SIGWINCH by someone looking at the back of the window
 * (`movement.size.1`).
 *
 * Load-bearing, and each fails silently:
 * - The scene mounts only while the back is showing or leaving. It owns a WebGL
 *   context, and the page's budget of those is shared with every terminal.
 * - Everything written on `.shell` comes off again (`clearFace`) on EVERY way
 *   out, including a lost context and a scene that threw: a transform left
 *   behind would make the shell a containing block for its fixed children, and
 *   an `inert` left behind is a dead app.
 * - No three.js here. This file is in the first chunk; the scene is behind the
 *   one `lazy()` below (`verify:orchestration orch-zoom.3`).
 */
const MovementView = /* @__PURE__ */ lazy(() => import('./MovementView').then((m) => ({ default: m.MovementView })))
const MovementFlat = /* @__PURE__ */ lazy(() => import('./MovementBack').then((m) => ({ default: m.MovementFlat })))

/** Every inline style the turn writes on the shell, taken off together. */
export function clearFace(shell: HTMLElement | null): void {
  if (shell === null) return
  for (const name of ['transform', 'transform-origin', 'clip-path', 'opacity', 'filter', 'position', 'z-index', 'will-change']) shell.style.removeProperty(name)
}

class Guard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true } }
  override componentDidCatch(): void { this.props.onFail() }
  override render(): ReactNode { return this.state.failed ? null : this.props.children }
}

export interface MovementStageProps extends Omit<MovementBackProps, 'on'> {
  on: boolean
  shellRef: RefObject<HTMLDivElement | null>
}

export function MovementStage({ on, shellRef, ...back }: MovementStageProps): JSX.Element | null {
  const [present, setPresent] = useState(false)
  const [flat, setFlat] = useState(false)
  const [calm, setCalm] = useState(false)
  if (on && !present) {
    setPresent(true)
    setFlat(!webglAvailable())
    setCalm(prefersReducedMotion())
  }

  // The keyboard goes back where it was. Canvas does this for its own host; this covers the pages and the rail.
  const before = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const shell = shellRef.current
    if (!on || shell === null) return
    const active = document.activeElement
    before.current = active instanceof HTMLElement && shell.contains(active) ? active : null
    // Blurred here, not left to `inert`: Chromium's own fixup runs later, and a keystroke before it still reaches the terminal.
    before.current?.blur()
    shell.inert = true
    // Over the case from the first moment, so the scene can build under a front that has not changed.
    if (!flat && !calm) { shell.style.position = 'relative'; shell.style.zIndex = '1' }
    return () => {
      shell.inert = false
      window.setTimeout(() => { if (document.activeElement === document.body && before.current?.isConnected === true) before.current.focus({ preventScroll: true }) }, 0)
    }
  }, [on, shellRef]) // eslint-disable-line react-hooks/exhaustive-deps

  const gone = useCallback(() => { clearFace(shellRef.current); setPresent(false) }, [shellRef])
  const fall = useCallback(() => { clearFace(shellRef.current); setFlat(true) }, [shellRef])
  useEffect(() => () => clearFace(shellRef.current), [shellRef])
  // The flat list has no turn to finish.
  useEffect(() => { if (!on && flat && present) gone() }, [on, flat, present, gone])

  if (!present) return null
  return createPortal(
    <div className="mv" data-theme="dark" data-movement={flat ? 'flat' : 'scene'} data-movement-on={on || undefined} data-calm={calm || undefined}>
      <Guard key={flat ? 'flat' : 'scene'} onFail={flat ? () => { setTurned(false); gone() } : fall}>
        <Suspense fallback={<p className="mv__loading" role="status">Turning the window over</p>}>
          {flat
            ? on && <MovementFlat on {...back} />
            : <MovementView on={on} calm={calm} shellRef={shellRef} onGone={gone} onLost={fall} {...back} />}
        </Suspense>
      </Guard>
    </div>,
    document.body
  )
}
