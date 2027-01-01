import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { AgentShape, Button, Sheet } from '@renderer/eight'
import { OWN, type MoveChanges, type MoveLook, type MovePlan, type PlannedAgent, type PlannedRoom } from '@shared/moving'
import { ROOM_NAME_MAX } from '@shared/rooms'
import { askedOf, count, inRoom, staying, trouble } from './words'

const STAY = 'stay', NEW = 'new'
/** A room with sixty tasks says how many and shows the first few until it is asked. */
const FEW = 5

/** A teammate goes with all of their conversations; an agent with no name is its one conversation. */
const refOfAgent = (a: PlannedAgent): string => (a.agentId.startsWith('t:') ? `teammate:${a.agentId.slice(2)}` : `panel:${a.panelId ?? ''}`)
const STATE: Record<PlannedRoom['tasks'][number]['state'], string> = { todo: 'to do', working: 'being worked on', review: 'waiting for review', done: 'done' }

export interface MoveSheetProps {
  workspaceId: string
  first: Extract<MoveLook, { kind: 'plan' }>
  onClose: () => void
  onMoved: (moveId: string, rooms: number) => void
  /** Opens a panel in the current app. */
  onShow: (panelId: string) => void
}

/**
 * M1302. What would happen, before any of it does. Every change goes back to
 * main and the plan comes again, so what stands here is always what the button
 * would do: a yes that comes before the last answer shows that answer instead.
 */
export function MoveSheet({ workspaceId, first, onClose, onMoved, onShow }: MoveSheetProps): JSX.Element {
  const [seen, setSeen] = useState(first)
  const [changes, setChanges] = useState<MoveChanges>({})
  const [out, setOut] = useState<readonly { key: string; name: string }[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const here = useRef(true), top = useRef<HTMLParagraphElement>(null)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  /** The answer to the newest question, whatever order they come back in. */
  const newest = useRef<{ changes: MoveChanges; answer: Promise<MoveLook> }>({ changes: {}, answer: Promise.resolve(first) })
  const making = useRef(false)
  const { plan } = seen

  const ask = useCallback((next: MoveChanges): Promise<MoveLook> => window.canvas.moving.look(workspaceId, next).catch((e: unknown): MoveLook => ({ kind: 'refused', reason: e instanceof Error ? e.message : String(e) })), [workspaceId])
  const change = useCallback((did: MoveChanges): void => {
    if (making.current) return
    setChanges(did)
    const next = askedOf(did)
    setProblem(null)
    const mine = { changes: next, answer: ask(next) }
    newest.current = mine
    void mine.answer.then((look) => {
      if (!here.current || newest.current !== mine) return
      if (look.kind === 'plan') setSeen(look)
      else setProblem(look.reason)
    })
  }, [ask])

  const make = async (): Promise<void> => {
    if (making.current) return
    making.current = true
    setBusy(true)
    try {
      const drawn = seen.seal, asked = newest.current
      let look = await asked.answer
      // One that failed is asked again, or the button would give the same old answer for ever.
      if (look.kind === 'refused') { look = await ask(asked.changes); asked.answer = Promise.resolve(look) }
      if (!here.current) return
      if (look.kind === 'refused') { setProblem(look.reason); return }
      if (look.seal !== drawn) {
        setSeen(look)
        setProblem('Your last change is in now. Look again, then say yes.')
        top.current?.focus()
        return
      }
      const made = await window.canvas.moving.make(workspaceId, asked.changes, look.seal)
      if (made.kind === 'moved') { onMoved(made.moveId, made.roomIds.length); return }
      if (!here.current) return
      if (made.kind === 'changed') {
        const now = { kind: 'plan', plan: made.plan, seal: made.seal } as const
        newest.current = { changes: asked.changes, answer: Promise.resolve(now) }
        setSeen(now)
        setProblem('Your canvas changed while you were reading. This is what would happen now. Look again, then say yes.')
        top.current?.focus()
      } else setProblem(made.reason)
    } catch (e) {
      if (here.current) setProblem(e instanceof Error ? e.message : String(e))
    } finally { making.current = false; if (here.current) setBusy(false) }
  }

  /** Moved to another card, a row is drawn anew, and the keyboard was on the old one. It goes to the new one, or to the top. */
  const follow = useRef<string | null>(null)
  useEffect(() => {
    const ref = follow.current
    if (ref === null) return
    follow.current = null
    if (document.activeElement !== null && document.activeElement !== document.body) return
    const row = [...document.querySelectorAll<HTMLElement>('.one-move select')].find((x) => x.dataset.ref === ref)
    ;(row ?? top.current)?.focus()
  }, [seen])

  const without = (changes.without ?? []), put = changes.put ?? {}
  const send = (ref: string, to: string): void => {
    const { [ref]: _was, ...rest } = put
    const left = without.filter((x) => x !== ref)
    follow.current = ref
    if (to === STAY) change({ ...changes, put: rest, without: [...left, ref] })
    else change({ ...changes, without: left, put: { ...rest, [ref]: to === NEW ? `${OWN}${crypto.randomUUID()}` : to } })
  }
  const leaveOut = (room: PlannedRoom): void => {
    setOut((was) => [...was.filter((r) => r.key !== room.key), { key: room.key, name: room.name }])
    change({ ...changes, without: [...without, room.key] })
    // Its button goes with it, and the keyboard would be nowhere.
    top.current?.focus()
  }
  const bringBack = (key: string): void => {
    setOut((was) => was.filter((r) => r.key !== key))
    change({ ...changes, without: without.filter((x) => x !== key) })
    top.current?.focus()
  }
  const left = out.filter((r) => without.includes(r.key))
  const stays = staying(plan), many = stays.reduce((n, g) => n + g.things.length, 0)
  const alone = new Set(without), not = trouble(plan, askedOf(changes))

  return (
    <Sheet
      title="Bring your work into rooms" modal wide className="one-move" onClose={onClose}
      actions={
        <>
          <p className="one-move__sum" role="status">{plan.rooms.length === 0 ? 'Nothing here would go into a room.' : `${count(plan.rooms.length, 'room')} would be made.`}</p>
          <Button look="quiet" onClick={onClose}>Cancel</Button>
          <Button look="main" disabled={busy || plan.rooms.length === 0} onClick={() => { void make() }}>{busy ? 'Making the rooms' : plan.rooms.length === 0 ? 'Make the rooms' : `Make ${count(plan.rooms.length, 'room')}`}</Button>
        </>
      }
    >
      <p ref={top} tabIndex={-1} className="one-move__lead">Nothing starts, and your canvas stays as it is. A conversation that is going goes on. You can undo this, and a copy of the canvas is kept.</p>
      {problem !== null && <p className="one-move__trouble" role="alert">{problem}</p>}
      {not !== null && <p className="one-move__trouble" role="alert">{not}</p>}
      <ul className="one-move__rooms" aria-label="Rooms that would be made">
        {plan.rooms.map((room) => (
          <PlannedCard
            key={room.key} room={room} rooms={plan.rooms} given={changes.names?.[room.key]}
            onName={(name) => { change({ ...changes, names: { ...changes.names, [room.key]: name } }) }}
            onSend={send} onLeave={() => { leaveOut(room) }}
          />
        ))}
      </ul>
      {left.length > 0 && (
        <section className="one-move__out" aria-label="Rooms you left out">
          <h3>Left out</h3>
          <ul>{left.map((r) => <li key={r.key}><span dir="auto">{r.name}</span><Button look="quiet" aria-label={`Bring ${r.name} back`} onClick={() => { bringBack(r.key) }}>Bring back</Button></li>)}</ul>
        </section>)}
      {many > 0 && (
        <details className="one-move__stays">
          <summary>{count(many, 'thing')} would stay on the canvas</summary>
          <p>Nothing is taken away. All of it is where it was, in the current app.</p>
          <div>{stays.map((g) => <Group key={g.why} {...g} alone={alone} onShow={onShow} onBring={(ref) => { follow.current = ref; change({ ...changes, without: without.filter((x) => x !== ref) }) }} />)}</div>
        </details>)}
    </Sheet>
  )
}

function PlannedCard({ room, rooms, given, onName, onSend, onLeave }: {
  room: PlannedRoom; rooms: MovePlan['rooms']; given: string | undefined
  onName: (name: string) => void; onSend: (ref: string, to: string) => void; onLeave: () => void
}): JSX.Element {
  const [all, setAll] = useState(false)
  const shown = all ? room.tasks : room.tasks.slice(0, FEW), more = room.tasks.length - shown.length
  return (
    <li className="one-move__room">
      <div className="one-move__top">
        <input
          type="text" dir="auto" aria-label={`Name of the room ${room.name}`} maxLength={ROOM_NAME_MAX} placeholder={room.name}
          value={given ?? room.name} onChange={(e) => { onName(e.target.value) }}
        />
        <Button look="quiet" aria-label={`Leave out ${room.name}`} onClick={onLeave}>Leave out</Button>
      </div>
      <p className="one-move__why">{room.why}. {inRoom(room)}.</p>
      <ul className="one-move__things">
        {room.agents.map((a) => (
          <li key={a.agentId}>
            <AgentShape id={a.agentId} name={a.name} mark="idle" size={28} />
            <span className="one-move__name" dir="auto">{a.name}</span>
            <Where of={refOfAgent(a)} name={a.name} at={room} rooms={rooms} onSend={(to) => { onSend(refOfAgent(a), to) }} />
          </li>
        ))}
        {shown.map((t) => (
          <li key={t.itemId}>
            {t.merged === undefined ? <span className="one-move__dot" aria-hidden="true" /> : <svg className="one-move__done" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>}
            <span className="one-move__name" dir="auto">{t.title}<small>{t.merged === undefined ? STATE[t.state] : `merged into ${t.merged.into}`}</small></span>
            <Where of={`task:${t.itemId}`} name={t.title} at={room} rooms={rooms} onSend={(to) => { onSend(`task:${t.itemId}`, to) }} />
          </li>
        ))}
        {room.yours.map((y) => (
          <li key={y.panelId}>
            <svg className="one-move__yours" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4.5l3.5 3.5L3 11.5M8.5 12H13" /></svg>
            <span className="one-move__name" dir="auto">{y.name}<small>your terminal</small></span>
            <Where of={`panel:${y.panelId}`} name={y.name} at={room} rooms={rooms} onSend={(to) => { onSend(`panel:${y.panelId}`, to) }} />
          </li>
        ))}
      </ul>
      {more > 0 && <Button look="quiet" onClick={() => { setAll(true) }}>{`Show ${more} more`}</Button>}
    </li>
  )
}

/** Where one thing goes. The rooms are listed once somebody is about to choose: two hundred tasks times fifty rooms is ten thousand rows nobody reads. */
function Where({ of, name, at, rooms, onSend }: { of: string; name: string; at: PlannedRoom; rooms: MovePlan['rooms']; onSend: (to: string) => void }): JSX.Element {
  const [ready, setReady] = useState(false)
  const open = (): void => { setReady(true) }
  return (
    <select data-ref={of} aria-label={`Where ${name} goes`} value={at.key} onPointerDown={open} onFocus={open} onChange={(e) => { onSend(e.target.value) }}>
      {ready ? rooms.map((r) => <option key={r.key} value={r.key}>{r.name}</option>) : <option value={at.key}>{at.name}</option>}
      {ready && <><option value={NEW}>A new room</option><option value={STAY}>Stays on the canvas</option></>}
    </select>
  )
}

function Group({ why, things, alone, onShow, onBring }: ReturnType<typeof staying>[number] & { alone: ReadonlySet<string>; onShow: (panelId: string) => void; onBring: (ref: string) => void }): JSX.Element {
  return (
    <section>
      <h3>{why}</h3>
      <ul>
        {things.map(({ thing, fate }) => {
          const panel = fate.kind === 'stays' && 'panelId' in fate.open && (thing.sort === 'panel' || thing.sort === 'pin' || thing.sort === 'group') ? fate.open.panelId : undefined
          return (
            <li key={thing.ref}>
              <span className="one-move__name" dir="auto">{thing.name}</span>
              {alone.has(thing.ref) && <Button look="quiet" aria-label={`Bring ${thing.name} along`} onClick={() => { onBring(thing.ref) }}>Bring along</Button>}
              {panel !== undefined && <Button look="quiet" aria-label={`Show ${thing.name} in the current app`} onClick={() => { onShow(panel) }}>Show</Button>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
