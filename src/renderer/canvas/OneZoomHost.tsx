import { Component, lazy, Suspense, useEffect, type JSX, type ReactNode } from 'react'
import type { OneEngine } from '../one/contract'
import { isHosted } from '../hosted'
import { labOn } from '../labs/useLabs'
import { notify } from '../shell/toast'
import { floorStands } from './one-first'

// M1001. Lazy: with the switch off the current app loads none of the new window.
const OneZoom = lazy(() => import('../one/OneZoom'))

/**
 * M1001. A failure in the new window costs the new window. Without this an
 * error in any of its parts, or a chunk that did not load, takes the whole tree
 * with it: the canvas, and every hook that is running an agent. And the switch
 * is saved, so the next launch would do it again. This file is not in the lazy
 * chunk for that reason.
 */
class Guard extends Component<{ children: ReactNode }, { why: string | null }> {
  override state = { why: null as string | null }
  static getDerivedStateFromError(e: unknown): { why: string } { return { why: e instanceof Error ? e.message : String(e) } }
  // M1277. The app may have been told that it is covered before this window drew anything (`openToFloor`), and these words are in the app.
  override componentDidCatch(): void { delete document.body.dataset.oneZoom; floorStands() }
  override render(): ReactNode {
    if (this.state.why === null) return this.props.children
    return (
      <div role="alert" style={{ position: 'fixed', insetInline: 0, bottom: 0, zIndex: 1000, padding: 16, background: 'var(--s-3)', color: 'var(--fg)' }}>
        Your rooms stopped: {this.state.why}. Your agents are still running.{' '}
        <button type="button" onClick={() => this.setState({ why: null })}>Try again</button>{' '}
        <button type="button" onClick={() => { void window.canvas.settings.set('labs.oneZoom', false) }}>Go to the canvas</button>
      </div>
    )
  }
}

export function OneZoomHost({ engine }: { engine: Omit<OneEngine, 'rooms'> }): JSX.Element {
  // Switched off before the window was there to take it back itself.
  useEffect(() => () => {
    delete document.body.dataset.oneZoom
    // M1407. From here, so that every way to the canvas says it. What hands work on is in the window, and stops with it.
    if (!labOn('oneZoom')) notify({ sentence: 'This is the canvas', outcome: 'done', ms: 8000, detail: `Your rooms give out no new work until you go back: ${isHosted() ? 'Settings, then Show your rooms' : 'View, then Your Rooms'}.` })
  }, [])
  return <Guard><Suspense fallback={null}><OneZoom engine={engine} /></Suspense></Guard>
}
