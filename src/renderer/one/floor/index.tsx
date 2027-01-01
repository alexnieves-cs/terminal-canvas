import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { AgentShape, Headline, isStill, type GroundLight } from '@renderer/eight'
import type { Room } from '@shared/rooms'
import { stepFrom, type FloorPlan } from '../camera/levels'
import { floorStands } from '@renderer/canvas/one-first'
import type { Place } from '../contract'
import { crossings, NOBODY, roomSentence, says, UNKNOWN_AGENT, type FloorAgent, type FloorRoom, type Outside } from './facts'
import './floor.css'

/**
 * M1101. THE FLOOR: every room, who is in it, what each agent is doing, and what waits for you.
 *
 * A card is one button, read out as one sentence. The agents in it are listed
 * beside the button for a screen reader, because a list inside a button is read
 * as one run of words.
 */
export interface FloorProps {
  floor: FloorRoom[] | null
  outside: Outside
  /** Why the rooms could not be read. */
  unread: string | null
  /** The records, to see who moved. */
  rooms: Room[] | null
  plan: FloorPlan
  shown: boolean
  go: (place: Place) => void
  hint: (roomId: string | null) => void
}

const CROSS_MS = 1150
const partOfDay = (hour: number): string => (hour < 5 || hour >= 18 ? 'evening' : hour < 12 ? 'morning' : 'afternoon')

/** What the floor has no card for, in one sentence that says where it is. */
const elsewhere = ({ needs }: Outside): string => (needs.length === 0 ? '' : `${needs.length === 1 ? `${needs[0]} needs` : `${needs[0]} and ${needs.length - 1} more need`} you on the canvas, outside any room`)

export function headline(floor: readonly FloorRoom[], hour: number, outside: Outside = NOBODY): { hello: string; about: string; sub: string } {
  const waits = floor.reduce((n, r) => n + r.needs, outside.needs.length)
  // A room nobody has looked over starts nothing until somebody does: that is waiting for you too, and it is not a question.
  const strange = floor.filter((r) => r.unread).length
  const look = strange === 0 ? '' : `${strange} ${strange === 1 ? 'room waits' : 'rooms wait'} to be looked over`
  const at = floor.flatMap((r) => r.agents.filter((a) => a.lentTo === undefined))
  const busy = at.filter((a) => a.mark === 'build' || a.mark === 'check').length
  const work = at.length === 0 ? 'No agents in your rooms yet' : busy === 0 ? 'No agent in a room is working right now' : `${busy} of ${at.length} ${at.length === 1 ? 'agent' : 'agents'} working`
  return {
    hello: `Good ${partOfDay(hour)}.`,
    about: waits === 0 ? (look === '' ? 'Nothing needs you.' : `${look}.`) : `${waits} ${waits === 1 ? 'thing needs' : 'things need'} you.`,
    sub: [work, elsewhere(outside), waits === 0 ? '' : look].filter((s) => s !== '').join('. ')
  }
}

/** Light where the agents are: at a card's edge, never under its paper. */
export function floorLights(floor: readonly FloorRoom[], plan: FloorPlan): GroundLight[] {
  // Thirty agents are not five times as bright as six: the words on the ground must still be read.
  const dim = Math.min(1, Math.sqrt(9 / Math.max(1, floor.reduce((n, r) => n + r.agents.length, 0))))
  return floor.flatMap((room, i) => {
    const card = plan.cards[i]
    if (card === undefined) return []
    const here = room.agents.filter((a) => a.lentTo === undefined)
    return here.map((a, j): GroundLight => ({
      id: a.id, state: a.mark, weight: dim * (a.mark === 'idle' ? 0.2 : a.mark === 'need' ? 0.8 : 0.55), radius: 250,
      x: card.x + (card.w * (j + 0.5)) / here.length, y: j % 2 === 0 ? card.y : card.y + card.h
    }))
  }).sort((a, b) => b.weight - a.weight)
}

const said = (a: FloorAgent): string => `${a.name}, ${a.lentTo !== undefined ? `lent to ${a.lentTo}` : `${says(a) === a.word || says(a).startsWith(`${a.word},`) ? says(a) : `${a.word}, ${says(a)}`}${a.from === undefined ? '' : `, on loan from ${a.from}`}`}`

/** How many faces fit, and how much can be said beside each without cutting it off. */
function seating(card: { w: number; h: number }, count: number): { size: number; words: 'full' | 'short' | null; most: number } {
  // A face with its name takes 56 down; the headings and the last line take 164.
  const tall = Math.max(1, Math.floor((card.h - 164 + 12) / 56)), wide = Math.max(1, Math.floor((card.w - 48 + 16) / 156))
  if (count <= tall) return { size: 44, words: 'full', most: count }
  if (count <= wide * tall) return { size: 44, words: 'short', most: count }
  const size = count > 12 ? 30 : count > 6 ? 38 : 48
  const most = Math.max(1, Math.floor((card.w - 40) / (size + 16))) * Math.max(1, Math.floor((card.h - 150) / (size + 14)))
  return { size, words: null, most: count > most ? Math.max(1, most - 1) : most }
}

export default function Floor({ floor, outside, unread, rooms, plan, shown, go, hint }: FloorProps): JSX.Element {
  const [at, setAt] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  // M1275. When the rooms were first there to be seen, for scripts/bench-one-open.cjs. One mark for the life of the page.
  useEffect(() => { if ((floor !== null || unread !== null) && performance.getEntriesByName('one:floor').length === 0) requestAnimationFrame(() => { performance.mark('one:floor'); floorStands() }) }, [floor, unread])
  if (floor === null) return <div className="one-floor__empty">{unread === null ? <p>Reading the rooms</p> : <p role="alert">The rooms could not be read. {unread}</p>}</div>
  if (floor.length === 0) return <div className="one-floor__empty"><Headline sub={outside.needs.length === 0 ? 'A room is a team of agents with one goal.' : elsewhere(outside)}>No rooms yet.</Headline></div>
  const top = headline(floor, new Date().getHours(), outside)
  const tab = floor.some((r) => r.id === at) ? at : floor[0]?.id
  const onKey = (e: KeyboardEvent, i: number): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    const to = stepFrom(i, e.key, floor.length, plan.columns)
    if (to === i) return
    e.preventDefault()
    list.current?.querySelectorAll<HTMLElement>('.one-floor__card')[to]?.focus({ preventScroll: true })
  }
  return (
    <>
      <div className="one-floor__head"><Headline lit={top.about} sub={top.sub}>{top.hello}</Headline></div>
      <ul className="one-floor__rooms" aria-label="Rooms" ref={list}>
        {floor.map((room, i) => {
          const card = plan.cards[i]
          if (card === undefined) return null
          const seats = seating(card, room.agents.length)
          const over = room.agents.length - seats.most
          return (
            <li key={room.id} className="one-floor__room" data-room-card={room.id} style={{ left: card.x, top: card.y, width: card.w, height: card.h }}>
              <button
                type="button" className="one-floor__card" data-needs-you={room.needs > 0 || undefined} tabIndex={room.id === tab ? 0 : -1}
                aria-label={`${roomSentence(room)}. ${room.line.who === undefined ? '' : `${room.line.who} `}${room.line.text}`}
                onClick={() => { go({ level: 'room', roomId: room.id }) }} onKeyDown={(e) => { onKey(e, i) }}
                onFocus={() => { setAt(room.id); hint(room.id) }} onPointerEnter={() => { hint(room.id) }} onPointerLeave={() => { hint(null) }}
              >
                <span className="one-floor__name">
                  <span dir="auto">{room.name}</span>
                  {room.needs > 0
                    ? <span className="one-floor__count">{room.needs} for you{room.paused ? ', paused' : ''}</span>
                    : room.tasks.accepted > 0 && <span className="one-floor__count">{room.tasks.accepted} of {room.tasks.total} accepted</span>}
                </span>
                <span className="one-floor__goal" dir="auto">{room.unread ? 'Nobody has looked this room over yet. Nothing starts until you do.' : room.goal}</span>
                <span className="one-floor__crew" data-words={seats.words ?? undefined}>
                  {room.agents.slice(0, seats.most).map((a) => (
                    <span key={a.id} className="one-floor__seat">
                      <AgentShape id={a.id} name={a.name === UNKNOWN_AGENT ? '?' : a.name} mark={a.mark} size={seats.size} away={a.lentTo !== undefined} />
                      {seats.words !== null && <span className="one-floor__who"><b dir="auto">{a.name}</b><span dir="auto">{says(a, seats.words)}</span></span>}
                    </span>
                  ))}
                  {over > 0 && <span className="one-floor__more">+{over}</span>}
                </span>
                <span className="one-floor__say">{room.line.who !== undefined && <><b>{room.line.who}</b> </>}{room.line.text}</span>
              </button>
              {room.agents.length > 0 && <ul className="one-unseen" aria-label={`Agents in ${room.name}`}>{room.agents.map((a) => <li key={a.id}>{said(a)}</li>)}</ul>}
            </li>
          )
        })}
      </ul>
      <Crossings rooms={rooms} floor={floor} shown={shown} list={list} />
    </>
  )
}

interface Flying { key: string; agent: FloorAgent; from: Box; to: Box; target: HTMLElement }
interface Box { x: number; y: number; w: number }

/** An agent the lead lent, crossing from one room to the other. Drawn only where somebody is looking. */
function Crossings({ rooms, floor, shown, list }: Pick<FloorProps, 'rooms' | 'shown'> & { floor: FloorRoom[]; list: { readonly current: HTMLUListElement | null } }): JSX.Element {
  const before = useRef<Room[] | null>(null)
  /** Where each agent was last drawn: a seat on loan is gone from the page by the time its going home is known. */
  const spots = useRef(new Map<string, Box>())
  const [flying, setFlying] = useState<Flying[]>([])
  useLayoutEffect(() => {
    const el = list.current
    const moved = crossings(before.current, rooms ?? [])
    if (rooms !== null) before.current = rooms
    // M1491. Nobody is looking at the floor the moment a room is pressed, and a read here laid out the new room before its time.
    if (el === null || !shown) return
    const origin = el.getBoundingClientRect()
    const spotOf = (node: Element): Box => { const b = node.getBoundingClientRect(); return { x: b.left - origin.left, y: b.top - origin.top, w: b.width } }
    const seat = (roomId: string, id: string): HTMLElement | null => el.querySelector(`[data-room-card="${CSS.escape(roomId)}"] [data-agent-id="${CSS.escape(id)}"]`)
    const next = isStill() ? [] : moved.flatMap((m): Flying[] => {
      const target = seat(m.toRoom, m.agentId), agent = floor.find((r) => r.id === m.toRoom)?.agents.find((a) => a.id === m.agentId)
      const from = spots.current.get(`${m.fromRoom} ${m.agentId}`)
      return target === null || agent === undefined || from === undefined ? [] : [{ key: `${m.agentId} ${m.toRoom}`, agent, from, to: spotOf(target), target }]
    })
    spots.current.clear()
    for (const r of floor) for (const a of r.agents) { const node = seat(r.id, a.id); if (node !== null) spots.current.set(`${r.id} ${a.id}`, spotOf(node)) }
    if (next.length > 0) setFlying((now) => [...now.filter((f) => !next.some((n) => n.agent.id === f.agent.id)), ...next])
  }, [rooms, floor, shown, list])
  const over = useMemo(() => (key: string) => { setFlying((now) => now.filter((f) => f.key !== key)) }, [])
  return <>{flying.map((f) => <Crosser key={f.key} it={f} over={over} />)}</>
}

function Crosser({ it, over }: { it: Flying; over: (key: string) => void }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const { from, to, target, key } = it
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return undefined
    const up = Math.min(130, Math.max(24, Math.hypot(to.x - from.x, to.y - from.y) * 0.28))
    // An arc, a little larger on the way over, as something carried is.
    const frames = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12, high = 4 * t * (1 - t)
      return { transform: `translate(${from.x + (to.x - from.x) * t}px, ${from.y + (to.y - from.y) * t - up * high}px) scale(${1 + 0.35 * high})` }
    })
    target.style.opacity = '0'
    const run = el.animate(frames, { duration: CROSS_MS, easing: 'cubic-bezier(.5,.05,.25,1)', fill: 'both' })
    run.onfinish = () => { over(key) }
    return () => { run.cancel(); target.style.opacity = '' }
  }, [from, to, target, key, over])
  return <div ref={ref} className="one-floor__fly" aria-hidden="true" style={{ left: 0, top: 0, width: to.w }}><AgentShape id={it.agent.id} name={it.agent.name} mark={it.agent.mark} size={to.w} /></div>
}
