import { useSyncExternalStore } from 'react'
import { FULL_SETTING, isFullMode, labsOff, type LabId } from '@shared/labs'

/**
 * M496. Which hidden surfaces are switched back on, for the renderer.
 *
 * One module-level copy, read through `settings.list` and re-read on
 * `settings:changed`, the way the overview's toggle is (useShellSettings): a
 * switch from the Settings page, the palette or `tc` must apply without the
 * palette ever opening. Until the first read lands each lab is at its default,
 * so a launch never flashes a hidden door and then takes it away.
 */

// M1407. Except the One zoom window, which waits for the answer: it is a whole
// window, and a person who went back to the canvas would see it come and go at every launch.
let off: ReadonlySet<LabId> = new Set<LabId>([...labsOff(() => undefined), 'oneZoom'])
// M642. Simple until the first read says otherwise, for the same no-flash reason.
let full = false
/** M1408. The settings have been read, so what is off is what the person said. */
let known = false
const listeners = new Set<() => void>()
let started = false

/** M847. The custom ACP command is set: the one non-lab fact the opt-in rows need, read on the same subscription. */
let acpCommandSet = false

function read(): void {
  void window.canvas.settings.list().then((rows) => {
    const valueOf = (id: string): unknown => rows.find((row) => row.id === id)?.value
    const command = valueOf('agents.acpCommand')
    acpCommandSet = typeof command === 'string' && command.trim() !== ''
    const next = labsOff(valueOf)
    const nextFull = isFullMode(valueOf)
    const first = !known
    known = true
    if (!first && nextFull === full && next.size === off.size && [...next].every((id) => off.has(id))) return
    full = nextFull
    if (!(next.size === off.size && [...next].every((id) => off.has(id)))) off = next
    for (const listener of listeners) listener()
  })
}

function start(): void {
  if (started) return
  started = true
  read()
  window.canvas.settings.onChanged(read)
}

function subscribe(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const snapshot = (): ReadonlySet<LabId> => off

/** The labs that are off right now. A new Set only when the answer changes, so it is a stable memo key. */
export function useLabsOff(): ReadonlySet<LabId> {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** Whether one lab's doors are shown. */
export function useLab(id: LabId): boolean {
  return !useLabsOff().has(id)
}

/** M1408. Whether the settings have been read yet: until then a switch that is off may only be unread. */
export function useLabsKnown(): boolean {
  return useSyncExternalStore(subscribe, () => known, () => known)
}

/** For an event handler, read when it fires: a key handler bound once must not hold a stale answer. */
export function labOn(id: LabId): boolean {
  start()
  return !off.has(id)
}

const fullSnapshot = (): boolean => full

/** M642. Whether the product is in Full mode (Simple is the default). */
export function useFullMode(): boolean {
  return useSyncExternalStore(subscribe, fullSnapshot, fullSnapshot)
}

/** M642. The one write: the View menu's item and nothing else calls it. Settings and the palette write the row themselves. */
export function setFullMode(next: boolean): void {
  void window.canvas.settings.set(FULL_SETTING, next)
}

/**
 * M847. The opt-in chat rows' two facts, for a PLAIN read (the palette's
 * row builders and `backendAvailable` are not hooks). Starts the
 * subscription when there is a bridge to start it on; with none, or one
 * without a settings door (a harness), the answer is each fact's default:
 * off, unset.
 */
export function optInAgents(): { on: boolean; customCommand: boolean } {
  // A harness's bridge can be partial (no settings door): read only from a whole one.
  const settings = typeof window !== 'undefined' ? (window as { canvas?: { settings?: { list?: unknown; onChanged?: unknown } } }).canvas?.settings : undefined
  if (typeof settings?.list === 'function' && typeof settings.onChanged === 'function') start()
  return { on: !off.has('agents'), customCommand: acpCommandSet }
}
