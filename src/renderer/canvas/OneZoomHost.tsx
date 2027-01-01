import { Component, lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore, type JSX, type ReactNode } from 'react'
import type { OneEngine } from '../one/contract'
import { labOn } from '../labs/useLabs'
import { notify, unsay } from '../shell/toast'
import { roomsClient } from '../rooms/rooms-client'
import { inRooms, leftRooms, sayLeft } from './left-rooms'
import { floorStands } from './one-first'

// M1001. Lazy: with the switch off the current app loads none of the new window.
const OneZoom = lazy(() => import('../one/OneZoom'))
const Behind = lazy(() => import('../one/behind'))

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

const AWAY = 'one-away'

export function OneZoomHost({ engine }: { engine: Omit<OneEngine, 'rooms'> }): JSX.Element {
  // Switched off before the window was there to take it back itself.
  useEffect(() => { unsay(AWAY); inRooms(); return () => {
    delete document.body.dataset.oneZoom
    if (!labOn('oneZoom')) leftRooms()
  } }, [])
  return <Guard><Suspense fallback={null}><OneZoom engine={engine} /></Suspense></Guard>
}

/** M1407. Every way to the canvas says where the rooms went, and (M1408) what becomes of their work, which only what is mounted now can say. */
function useSaidLeft(detail: string | null): void {
  useEffect(() => { if (detail !== null && sayLeft()) notify({ sentence: 'This is the canvas', outcome: 'done', id: AWAY, ms: 8000, detail }) }, [detail])
}
const BACK = 'To see your rooms: View, then Your Rooms.'
const GOES_ON = `Work in your rooms goes on. ${BACK}`

/** What failed is said once, and the canvas is left as it was. */
class BehindGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true } }
  override componentDidCatch(e: unknown): void {
    notify({ sentence: 'Your rooms stopped', outcome: 'failed', detail: `${e instanceof Error ? e.message : String(e)}. To start them again: View, then Your Rooms.` })
  }
  override render(): ReactNode { return this.state.failed ? <NobodyAnswers why={STOPPED} /> : this.props.children }
}

const STOPPED = 'The rooms stopped on the Mac. Choose View, then Your Rooms, there.'
const NO_ROOM = 'The app shows the canvas, and there is no room in this workspace. Choose View, then Your Rooms, on the Mac.'

/** Asked from outside the window, by the phone. Without this the answer is that the app may be starting, for as long as anybody asks. */
export function NobodyAnswers({ why, left = BACK }: { why: string; left?: string }): null {
  useSaidLeft(left)
  useEffect(() => window.canvas.decide?.onAsk(() => Promise.resolve({ kind: 'no', no: 'closed', reason: why })), [why])
  return null
}

/**
 * M1408. The canvas is in front, and the rooms go on: the same runner, lead and
 * rule as in the window, with nothing of them drawn. Somebody with no room loads
 * none of it. One with no work yet may have a plan on its way.
 */
export function RoomsBehind({ engine }: { engine: Omit<OneEngine, 'rooms'> }): JSX.Element | null {
  const { workspaceId } = engine
  const client = useMemo(() => roomsClient(window.canvas.room, workspaceId), [workspaceId])
  const [unread, setUnread] = useState(false)
  useEffect(() => { client.load().then(() => setUnread(false), (e: unknown) => { setUnread(true); notify({ sentence: 'Your rooms could not be read, so nothing in them goes on', outcome: 'failed', detail: `${e instanceof Error ? e.message : String(e)}. To try again: View, then Your Rooms.` }) }) }, [client])
  const rooms = useSyncExternalStore(client.subscribe, client.get)
  useSaidLeft((rooms?.length ?? 0) > 0 ? GOES_ON : null)
  if (unread) return <NobodyAnswers why={STOPPED} />
  if (rooms !== null && rooms.length === 0) return <NobodyAnswers why={NO_ROOM} />
  return rooms !== null ? <BehindGuard key={workspaceId}><Suspense fallback={null}><Behind engine={{ ...engine, rooms: client }} /></Suspense></BehindGuard> : null
}
