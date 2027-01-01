import { useRef, useSyncExternalStore } from 'react'
import { panelState } from '@renderer/panels/panel-state'
import type { PanelSession } from '@renderer/session/panel-session'
import type { Registry } from '@renderer/session/session-registry'
import type { OneEngine, Place } from '../contract'
import { useRooms } from '../use-rooms'

const NEVER = (): (() => void) => () => {}

/**
 * M1303. One terminal's session and what to say of it. It hears when any session
 * starts or ends, and never what one prints, so a terminal that
 * prints for hours draws nothing here but its own picture.
 */
export function useOwn(registry: Registry, panelId: string, listening: boolean): { session: PanelSession | undefined; word: string; over: string | null } {
  useSyncExternalStore(listening ? registry.subscribe : NEVER, registry.statusVersion)
  const session = registry.get(panelId), status = session?.status
  return {
    session,
    word: panelState({ kind: 'terminal', status, dormant: session?.dormant ?? false }, undefined).word,
    over: status?.kind === 'error' ? `It could not start: ${status.message}` : status?.kind === 'exited' ? 'It ended.' : null
  }
}

/** Whether this screen is the person's own. Taken out or closed while it is open it stays that until they leave, unless an agent was hired in it. */
export function useIsYours(engine: OneEngine, place: Extract<Place, { level: 'screen' }>): boolean {
  const rooms = useRooms(engine.rooms), was = useRef(false), id = place.panelId
  const listed = rooms?.some((r) => r.yours?.includes(id)) === true
  was.current = listed || (was.current && rooms?.some((r) => r.team.some((s) => s.panelId === id)) !== true)
  return was.current
}
