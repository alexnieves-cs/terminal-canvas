import { useLayoutEffect, useRef, type JSX } from 'react'
import type { PanelSession } from '@renderer/session/panel-session'
import type { Registry } from '@renderer/session/session-registry'
import { paperOf } from './TerminalPicture'

/** The panel's own terminal, here while this is mounted. */
export function LentTerminal({ registry, panelId, session }: { registry: Registry; panelId: string; session: PanelSession }): JSX.Element {
  const slot = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = slot.current
    if (el === null) return undefined
    const giveBack = registry.lend(panelId, el)
    const sized = new ResizeObserver(() => registry.resize(panelId, el))
    sized.observe(el)
    return () => { sized.disconnect(); giveBack?.() }
    // The session, not only its id: a restart makes a new terminal under the same one.
  }, [registry, panelId, session])
  return <div ref={slot} className="zv-term" style={{ background: paperOf(registry, panelId).ground }} />
}
