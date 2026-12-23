import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type JSX } from 'react'
import { Button } from '@renderer/eight'
import type { Registry } from '@renderer/session/session-registry'
import { LentTerminal } from './LentTerminal'
import { closeOwn, openOwn, ownTerminal } from './hands'

/** M1122. Beside a chat agent you took over: a terminal of your own, in its folder. */
export function OwnTerminal({ registry, panelId, cwd }: { registry: Registry; panelId: string; cwd: string }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const id = ownTerminal(panelId)
  useSyncExternalStore(registry.subscribe, registry.version)
  const session = registry.get(id)
  const open = (): void => {
    const el = box.current
    if (el !== null) openOwn(registry, panelId, cwd, { width: el.clientWidth, height: el.clientHeight })
  }
  useLayoutEffect(open, [registry, panelId, cwd])
  const running = session?.status.kind === 'running'
  useEffect(() => {
    if (!running || !registry.hold(id)) return undefined
    // It can come minutes after it was asked for. Somebody writing elsewhere by then goes on writing there.
    const at = document.activeElement
    if (at === null || at === document.body || at.closest('.zv-full') !== null || at.classList.contains('one')) registry.get(id)?.handle.focus()
    return () => { registry.release(id, { anyway: true }) }
  }, [registry, id, running])
  const over = session?.status.kind === 'exited' || session?.status.kind === 'error'
  return (
    <div ref={box} className="zv-own" role="group" aria-label="Your terminal in its folder">
      {session?.spawned === true && !over && <LentTerminal registry={registry} panelId={id} session={session} />}
      {over && <div className="zv-nothing"><p>{session.status.kind === 'error' ? 'Your terminal could not start here.' : 'Your terminal ended.'}</p><Button onClick={() => { void closeOwn(panelId).then(open) }}>Open it again</Button></div>}
    </div>
  )
}
