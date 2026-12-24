import { useSyncExternalStore } from 'react'
import { panelState } from '@renderer/panels/panel-state'
import type { PanelSession } from '@renderer/session/panel-session'
import type { Registry } from '@renderer/session/session-registry'

const NEVER = (): (() => void) => () => {}

/**
 * M1303. One terminal's session and what to say of it. It hears when a session
 * starts, ends or is lent, and never what one prints, so a terminal that
 * prints for hours draws nothing here but its own picture.
 */
export function useOwn(registry: Registry, panelId: string, listening: boolean): { session: PanelSession | undefined; word: string; over: string | null } {
  useSyncExternalStore(listening ? registry.subscribe : NEVER, registry.version)
  const session = registry.get(panelId), status = session?.status
  return {
    session,
    word: panelState({ kind: 'terminal', status, dormant: session?.dormant ?? false }, undefined).word,
    over: status?.kind === 'error' ? `It could not start: ${status.message}` : status?.kind === 'exited' ? 'It ended.' : null
  }
}
