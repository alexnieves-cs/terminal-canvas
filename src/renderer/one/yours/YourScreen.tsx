import { useEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { Button } from '@renderer/eight'
import type { PartProps, Place } from '../contract'
import { LentTerminal } from '../screen/LentTerminal'
import { TerminalPicture } from '../screen/TerminalPicture'
import { takeOut } from './acts'
import { useOwn } from './use-own'
import { handsOn, isOwn, nameOf, placeOf } from './which'
import './yours.css'

type AtScreen = PartProps & { place: Extract<Place, { level: 'screen' }> }

/**
 * M1303. One of your own terminals, full size. It is the panel's real terminal,
 * lent for as long as this is open, so nothing in it restarts. It is yours from
 * the first key: there is nobody to take it over from.
 */
export function YourScreen({ engine, place, go, shown }: AtScreen): JSX.Element {
  const { panelId, roomId } = place, { registry } = engine
  const panel = engine.panels.find((p) => p.rect.id === panelId)
  const { session, over } = useOwn(registry, panelId, shown)
  const [problem, setProblem] = useState<string | null>(null)
  const again = useRef<HTMLButtonElement>(null)
  const closed = panel === undefined || !isOwn(panel)
  const pressedAt = useRef<EventTarget | null>(null)
  const running = session?.status.kind === 'running', asleep = session?.dormant === true
  const rect = panel?.rect

  /** Opened by something else than a press here, and nobody has touched it since. */
  const outside = useRef(false), came = useRef<{ at?: typeof place; shown: boolean }>({ shown: false })
  useEffect(() => {
    // A pinch that springs back arrives again at the same place, and a second show of this one finds somebody here.
    if (shown && !came.current.shown && came.current.at !== place) outside.current = place.outside === true
    came.current = { at: shown ? place : came.current.at, shown }
  }, [shown, place])
  const touched = (): void => { outside.current = false }

  const due = shown && session !== undefined && !session.spawned && !asleep
  useEffect(() => { if (due && rect !== undefined) registry.start(rect.id, { width: rect.w, height: rect.h }) }, [due, registry, rect])
  /** Somebody at a field or a button elsewhere stays there, whatever this terminal does meanwhile. The camera leaves the keyboard on the level itself, and that is nobody's. Opened from outside, what somebody is typing at that moment would run here. */
  const free = (): boolean => { if (outside.current) return false; const at = document.activeElement; return at === null || at.closest('.yours-full') !== null || !at.matches('input, textarea, select, button, a[href], [contenteditable]') }
  // Shown in another place than its panel it can only be watched, until somebody holds it.
  useEffect(() => {
    if (!shown || !running || !registry.hold(panelId)) return undefined
    if (free()) registry.get(panelId)?.handle.focus()
    return () => { registry.release(panelId, { anyway: true }) }
  }, [registry, panelId, shown, running])
  useEffect(() => { if (shown && (closed || asleep || over !== null) && free()) again.current?.focus({ preventScroll: true }) }, [shown, closed, asleep, over])

  const room: Place = { level: 'room', roomId }
  const out = async (): Promise<void> => {
    const r = await takeOut(engine, roomId, panelId)
    if (r.ok) go(room)
    else setProblem(r.reason)
  }
  const close = (): void => {
    engine.paletteActions.closePanel(panelId)
    void takeOut(engine, roomId, panelId)
    go(room)
  }
  // The Return that opened this, held down, would go on into the program.
  const onRepeat = (e: KeyboardEvent): void => {
    touched()
    if (!e.repeat) pressedAt.current = e.target
    else if (pressedAt.current !== e.target) { e.preventDefault(); e.stopPropagation() }
  }
  // Every key in it is the program's, Escape too. Only with ⌘ is one the window's, and that is the way out.
  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); go(room) } else if (!e.metaKey && (e.target as Element).closest('.xterm') !== null) e.stopPropagation()
  }

  if (panel === undefined || !isOwn(panel)) return (
    <section className="zv-full yours-full" aria-label="A terminal that was closed" onKeyDown={onKey}>
      <div className="yours-screen" data-full><div className="zv-nothing"><p>This terminal was closed.</p><Button ref={again} look="main" onClick={() => go(room)}>Back to the room</Button></div></div>
    </section>
  )
  const name = nameOf(panel)
  return (
    <section className="zv-full yours-full" aria-label={`${name}, your terminal`} onPointerDownCapture={touched} onClickCapture={touched} onKeyDownCapture={onRepeat} onKeyDown={onKey}>
      <div className="yours-screen" data-full>
        <header className="zv-head"><b>{placeOf(panel)}</b></header>
        {asleep
          ? <div className="zv-nothing"><p>It has not run since you opened the app.</p><Button ref={again} look="main" onClick={() => engine.paletteActions.startPanel(panelId)}>Wake it</Button></div>
          : over !== null
            ? <>
                {/* What it said last is why somebody comes here. */}
                {session?.spawned === true && session.status.kind === 'exited' && <TerminalPicture registry={registry} panelId={panelId} live={false} label={name} />}
                <div className="zv-nothing"><p>{over}</p><Button ref={again} look="main" onClick={() => engine.paletteActions.restartPanel(panelId)}>Start it again</Button></div>
              </>
            : shown && session?.spawned === true
              ? <LentTerminal registry={registry} panelId={panelId} session={session} />
              : <TerminalPicture registry={registry} panelId={panelId} live={false} label={name} />}
      </div>
      <div className="zv-hud" role="group" aria-label="Controls">
        <p><b>{name}</b> <span>{problem !== null ? '' : handsOn(panel, engine.panels) ? 'Yours. What it prints goes on along a link on your canvas.' : 'Yours. No agent is shown it.'}</span></p>
        {problem !== null && <p role="alert">{problem}</p>}
        <Button onClick={() => go(room)} aria-keyshortcuts="Meta+Escape">Back to the room <kbd>⌘ esc</kbd></Button>
        <Button onClick={() => { void out() }}>Take it out of this room</Button>
        <Button onClick={close}>Close it</Button>
      </div>
    </section>
  )
}
