import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { layoutFor, MAX_SEATS, seatAgents } from '@shared/movement/layout'
import { driveOf, movementLine, plateTexts, type MovementAgent } from '@shared/movement/state'
import { AgentCard, CrewList, headline, Rewind, useBack, useBackKeys, useWindRange, WIND_STEP, windTo, type MovementBackProps } from './MovementBack'
import { CROWN, MovementScene } from './movement-scene'
import { FADE_MS } from './turn'
import { startSound, stopSound, tick } from './sound'
import { setTurned } from './turn-toggle'

/**
 * M920–M922. The back of the window with the watch on it. This component is the
 * hands: it turns the app's state into `scene.drive`, lays the live front over
 * the case while it turns, and puts a real button under every balance so the
 * plate can be read and worked with a keyboard.
 *
 * Nothing that happens every frame goes through React. The face's transform,
 * the buttons' places and the part labels are written straight to the DOM from
 * the scene's own frame.
 */
interface Props extends MovementBackProps {
  calm: boolean
  shellRef: RefObject<HTMLDivElement | null>
  onGone(): void
  onLost(): void
}

const CARD_W = 432
const LIST_W = 320
const DRAG_PX = 5
/** Winding: how many seconds one pixel of the crown is worth. */
const CROWN_S = 6

export function MovementView(p: Props): JSX.Element {
  const { on, calm, shellRef, onGone, onLost } = p
  const back = useBack(p)
  const { crew, order, picked, pick } = back
  const span = useWindRange(on)
  const [ready, setReady] = useState(false)
  const [settled, setSettled] = useState(false)
  const [apart, setApart] = useState(false)
  const [listing, setListing] = useState(false)
  const [sound, setSound] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<MovementScene | null>(null)
  const spots = useRef(new Map<string, HTMLElement>())
  const tag = useRef<HTMLParagraphElement>(null)
  const labels = useRef(new Map<string, HTMLElement>())
  const live = useRef({ on, onGone, onLost, tagged: null as string | null, picked: null as string | null, sound })
  const tagged = hover ?? null
  live.current = { on, onGone, onLost, tagged, picked: picked?.id ?? null, sound }

  // On the plate: the longest-standing agents first, as many as it seats.
  const seated = useMemo(() => crew.agents.slice(0, MAX_SEATS), [crew.agents])
  const layout = layoutFor(seated.length)
  const ids = seated.map((a) => a.id).join('\n')
  const seats = useMemo(() => seatAgents(p.workspaceId, ids === '' ? [] : ids.split('\n'), layout), [p.workspaceId, ids, layout])

  const plates = useMemo(() => plateTexts(seated), [seated])

  const place = useCallback((): void => {
    const s = scene.current
    if (s === null) return
    for (const [id, el] of spots.current) {
      const at = s.spot(id)
      if (at === null) continue
      el.style.transform = `translate(${at.x - at.r}px, ${at.y - at.r}px)`
      el.style.width = el.style.height = `${at.r * 2}px`
    }
    const { tagged: t, picked: held } = live.current
    const at = t === null ? null : s.spot(t)
    if (tag.current !== null && at !== null) tag.current.style.transform = `translate(${at.x}px, ${at.y - at.r - 10}px) translate(-50%, -100%)`
    if (held !== null) for (const a of s.anchors(held)) { const el = labels.current.get(a.part); if (el !== undefined) el.style.transform = `translate(${a.x}px, ${a.y}px)` }
  }, [])

  useLayoutEffect(() => {
    const el = canvas.current
    const shell = shellRef.current
    if (el === null) return
    const s = new MovementScene(el, {
      onFace: (css, sheen) => {
        if (shell === null || calm) return
        const st = shell.style
        st.transformOrigin = '0 0'
        if (css === null) { st.opacity = '0'; st.transform = ''; st.filter = ''; return }
        st.opacity = ''
        st.transform = css
        st.clipPath = `inset(0 round ${Math.min(1, sheen * 5) * 5}vh)`
        st.filter = `brightness(${1 - sheen * 0.42})`
      },
      onRest: (side) => {
        if (side === 'back') { setSettled(true); return }
        // Thrown back to the front by hand: the toggle hears of it here.
        if (live.current.on) setTurned(false)
        if (calm) window.setTimeout(() => { if (!live.current.on) live.current.onGone() }, FADE_MS)
        else live.current.onGone()
      },
      onMove: place,
      onTick: (id, pan) => { if (live.current.sound) tick(id.length * 3 + id.charCodeAt(id.length - 1), pan) },
      onLost: () => live.current.onLost()
    }, calm)
    scene.current = s
    // For the budget check and the pictures. It reads and poses; it changes nothing an agent or a task has.
    ;(window as { __movement?: unknown }).__movement = { cost: () => s.cost(), spot: (id: string) => s.spot(id), hold: (yaw: number) => s.hold(yaw) }
    const sized = new ResizeObserver(() => s.resize())
    sized.observe(el)
    setReady(true)
    return () => {
      sized.disconnect()
      s.dispose()
      scene.current = null
      delete (window as { __movement?: unknown }).__movement
    }
  }, [calm, place, shellRef])

  useLayoutEffect(() => {
    if (!ready) return
    scene.current?.crew(layout, seated.flatMap((a) => { const seat = seats.get(a.id); const plate = plates.get(a.id); return seat === undefined || plate === undefined ? [] : [{ id: a.id, seat, ...plate }] }), { workspace: p.workspaceName })
  }, [ready, layout, seated, seats, plates, p.workspaceName])
  useLayoutEffect(() => {
    if (!ready) return
    scene.current?.drive(new Map(seated.map((a) => [a.id, { drive: driveOf(a), tone: a.tone, ...(a.heldBy === undefined ? {} : { heldBy: a.heldBy }) }])), crew.accepted)
  }, [ready, seated, crew.accepted])

  // Turn only once every shader is built, so the first frame of the turn is not a stall.
  const warm = useRef<Promise<void> | null>(null)
  useEffect(() => {
    const s = scene.current
    if (!ready || s === null) return
    if (!on) { setSettled(false); setApart(false); setHover(null); stopSound(); s.insets({ l: 0, r: 0, t: 0, b: 0 }); s.turn('front', calm); return }
    let stale = false
    warm.current ??= s.ready()
    void warm.current.then(() => { if (!stale && scene.current === s) s.turn('back', calm) }, () => live.current.onLost())
    return () => { stale = true }
  }, [on, ready, calm])
  useEffect(() => { if (on && sound) startSound(); else stopSound() }, [on, sound])
  useEffect(() => () => stopSound(), [])

  const pickedId = picked !== null && seats.has(picked.id) ? picked.id : null
  useEffect(() => { scene.current?.focus(pickedId) }, [pickedId, ready])
  useEffect(() => { scene.current?.takeApart(apart) }, [apart, ready])
  useEffect(() => {
    if (!settled) return
    scene.current?.insets({ l: listing ? LIST_W : 0, r: picked === null ? 0 : CARD_W, t: 56, b: 56 })
  }, [settled, listing, picked === null]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(place)

  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (settled) root.current?.focus({ preventScroll: true }) }, [settled])
  // Closing the card gives the keyboard back to the balance it came from.
  const lastPick = useRef<string | null>(null)
  useEffect(() => {
    if (picked !== null) { lastPick.current = picked.id; return }
    if (lastPick.current !== null) spots.current.get(lastPick.current)?.focus({ preventScroll: true })
    lastPick.current = null
  }, [picked])
  useBackKeys({ on, back, onEscape: () => { if (!apart) return false; setApart(false); return true } })

  const wind = useCallback((ago: number): void => {
    const was = crew.past === null ? 0 : Date.now() - crew.past
    scene.current?.wind((was - ago) / 1000 / CROWN_S, ago / 1000 / 90)
    windTo(ago)
  }, [crew.past])

  // ── the pointer: a press picks, a drag turns the case, the crown winds ─────
  const press = useRef<{ x: number; y: number; id: string | null; ago: number; moved: boolean } | null>(null)
  const onDown = (e: ReactPointerEvent): void => {
    if (e.button !== 0 || !on) return
    e.currentTarget.setPointerCapture(e.pointerId)
    press.current = { x: e.clientX, y: e.clientY, id: scene.current?.pick(e.clientX, e.clientY) ?? null, ago: crew.past === null ? 0 : Date.now() - crew.past, moved: false }
  }
  const onMove = (e: ReactPointerEvent): void => {
    const s = scene.current
    const at = press.current
    if (s === null || !on) return
    if (at === null) {
      s.leanTo((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1)
      const over = s.pick(e.clientX, e.clientY)
      setHover(over === CROWN ? null : over)
      if (canvas.current !== null) canvas.current.style.cursor = over === CROWN ? 'ns-resize' : over !== null ? 'pointer' : 'grab'
      return
    }
    if (!at.moved && Math.hypot(e.clientX - at.x, e.clientY - at.y) < DRAG_PX) return
    if (at.id === CROWN) { at.moved = true; if (span >= WIND_STEP) wind(Math.min(span, Math.max(0, at.ago + (e.clientY - at.y) * CROWN_S * 1000))); return }
    if (calm) return
    if (!at.moved) { at.moved = true; setHover(null); s.grab() }
    s.dragBy(e.movementX, e.movementY)
  }
  const onUp = (): void => {
    const at = press.current
    press.current = null
    if (at === null) return
    if (at.moved) { if (at.id !== CROWN) scene.current?.release(); return }
    if (at.id !== CROWN) pick(at.id)
  }

  const asking = order.filter((a) => a.tone === 'needs-you')
  const next = asking.find((a) => a.id !== picked?.id) ?? asking[0]
  const over = crew.agents.length - seated.length
  const tagAgent = seated.find((a) => a.id === tagged)
  const nameOf = (id: string): string | undefined => crew.agents.find((a) => a.id === id)?.name
  const step = (from: string, by: number): void => {
    const row = order.filter((a) => seats.has(a.id))
    const to = row[(row.findIndex((a) => a.id === from) + by + row.length) % row.length]
    if (to !== undefined) spots.current.get(to.id)?.focus({ preventScroll: true })
  }

  return (
    <>
      <canvas ref={canvas} className="mv__canvas" aria-hidden="true" data-shown={settled || undefined} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setHover(null)} />
      {on && !settled && !ready && <p className="mv__loading" role="status">Turning the window over</p>}
      {back.readers}
      <div ref={root} className="mv__ui" data-movement-ready={settled && on ? '' : undefined} tabIndex={-1} role="region" aria-label="The back of the window" inert={!settled || !on}>
        <div className="mv__spots" role="group" aria-label="Agents on the plate">
          {order.filter((a) => seats.has(a.id)).map((a) => (
            <button key={a.id} type="button" className="mv__spot" data-movement-agent={a.id} data-tone={a.tone} aria-pressed={picked?.id === a.id} aria-label={`${a.name}: ${movementLine(a, nameOf)}`}
              ref={(el) => { if (el === null) spots.current.delete(a.id); else spots.current.set(a.id, el) }}
              onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setHover(a.id) }} onBlur={() => setHover(null)} onClick={() => pick(a.id)}
              onKeyDown={(e) => { const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (by !== 0) { e.preventDefault(); step(a.id, by) } }} />
          ))}
        </div>
        {tagAgent !== undefined && !(apart && picked?.id === tagAgent.id) && (
          <p ref={tag} className="mv__tag" data-tone={tagAgent.tone} aria-hidden="true"><strong>{tagAgent.name}</strong><span><span className="decide__dot" />{movementLine(tagAgent, nameOf)}</span></p>
        )}
        {apart && picked !== null && partWords(picked).map(([part, name, words]) => (
          <p key={part} className="mv__part" data-movement-part={part} ref={(el) => { if (el === null) labels.current.delete(part); else labels.current.set(part, el) }}><strong>{name}</strong><span>{words}</span></p>
        ))}
        <header className="mv__bar">
          <div className="mv__bar-title"><h1>{p.workspaceName}</h1><p role="status" data-movement-headline>{headline(crew)}{over > 0 ? `. ${over} more in the list` : ''}</p></div>
          {next !== undefined && crew.past === null && <button type="button" className="decide__button decide__button--primary" data-movement-next onClick={() => pick(next.id)}>{asking.length === 1 ? 'Answer it' : `Answer next of ${asking.length}`}</button>}
          <button type="button" className="decide__button" aria-pressed={listing} data-movement-listing onClick={() => setListing((v) => !v)}>List</button>
          <button type="button" className="decide__button" aria-pressed={apart} data-movement-apart onClick={() => setApart((v) => !v)}>Take apart</button>
          <button type="button" className="decide__button" aria-pressed={sound} data-movement-sound onClick={() => setSound((v) => !v)}>Sound</button>
          <button type="button" className="decide__button" data-movement-back onClick={() => setTurned(false)}>Turn back</button>
        </header>
        {listing && <CrewList back={back} onPick={pick} note={over > 0 ? `The plate holds ${MAX_SEATS} agents. All ${crew.agents.length} are here.` : undefined} />}
        {picked !== null && <AgentCard p={p} back={back} agent={picked} />}
        <Rewind past={crew.past} span={span} onWind={wind} />
      </div>
    </>
  )
}

/** What each lifted part is, and the recorded fact it is showing. */
function partWords(a: MovementAgent): [string, string, string][] {
  return [
    ['balance', 'Balance', a.word],
    ...(a.steps === undefined ? [] : [['train', 'Train', `${a.steps.done} of ${a.steps.total} plan steps gilded`] as [string, string, string]]),
    ['escape', 'Escapement', a.recent === 0 ? 'no events in the last minute' : `${a.recent} ${a.recent === 1 ? 'event' : 'events'} in the last minute`],
    ...(a.contextLeft === undefined ? [] : [['barrel', 'Mainspring', `${Math.round(a.contextLeft * 100)}% of its context left`] as [string, string, string]])
  ]
}
