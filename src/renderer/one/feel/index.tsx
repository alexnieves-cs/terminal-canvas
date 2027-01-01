import { useEffect, useLayoutEffect, useRef, type JSX } from 'react'
import { useChatsVersion, getChat } from '@renderer/chat/chat-store'
import { isChatPanel } from '@renderer/panels/panels'
import { panelName } from '@renderer/palette/panel-name'
import { useRoomWaitings } from '@renderer/rules/ask-room'
import { handoverState, waitingFor, type AgentId, type Room } from '@shared/rooms'
import type { PartProps } from '../contract'
import { roomFacts } from '../room/facts'
import { talkOf } from '../room/view'
import { useSetting } from '../settings/use-setting'
import { useRooms } from '../use-rooms'
import { acceptedLine, gestureOf, hearFailures, hearNeeds, momentsBetween, needing, RANK, wordsOf, type Moment, type Needs, type Seat } from './moments'
import type { SoundWhen } from './notes'
import { sound } from './sound'
import { FeelStage } from './stage'
import './feel.css'

/** What comes within this long of each other is one gesture. */
const GATHER_MS = 160
/** And the next one waits until this one has been seen. */
const NEXT_MS = 1_100
/** What needs you is worked out from every conversation, and an answer being written changes one many times a second. */
const READ_MS = 500
/** A camera that has not come to rest by then: the light and the words are let go, and the sound was made. */
const PATIENCE_MS = 3_000

const chatOf = (panelId: string): Seat['chat'] => {
  const { snapshot: s, lastTurn } = getChat(panelId)
  return s === null ? null : { status: s.status, ...(s.exitCode === undefined ? {} : { exitCode: s.exitCode }), ...(s.exitSignal === undefined ? {} : { exitSignal: s.exitSignal }), ...(s.withYou === undefined ? {} : { withYou: s.withYou }), ...(lastTurn === undefined ? {} : { lastTurn }) }
}

/**
 * M1281. THE ONE PLACE THAT HEARS what happens in the rooms, and plays it. It draws nothing with React and
 * tells nobody: a lane that wants something seen writes it in the room's record.
 */
export default function FeelPart(props: PartProps): JSX.Element {
  const { engine, place } = props
  const host = useRef<HTMLDivElement>(null), under = useRef<HTMLDivElement>(null)
  const light = useSetting<boolean>('one.light').value, when = useSetting<SoundWhen>('one.sound').value
  const now = useRef({ engine, place, light, when })
  now.current = { engine, place, light, when }
  const off = !light && when === 'off'
  const heard = useRef<{ client: typeof engine.rooms; rooms: Room[] | null; needs: Needs | null; up: Map<AgentId, boolean> }>({ client: engine.rooms, rooms: null, needs: null, up: new Map() })
  const waiting = useRef<Moment[]>([])
  const play = useRef<(moments: Moment[]) => void>(() => {}), dark = useRef(() => {})
  /** Accepted with its proof in front of you. It goes home when you leave, however you leave. */
  const accepted = useRef<(Moment & { itemId: string }) | null>(null)
  const home = useRef<(from: (Moment & { itemId: string }) | null) => void>(() => {})

  useEffect(() => {
    const el = host.current, root = el?.closest<HTMLElement>('.one')
    if (el === null || under.current === null || root == null) return undefined
    const stage = new FeelStage(el, under.current, root)
    let timer = 0, free = 0
    const show = (): void => {
      timer = 0
      const moments = waiting.current, gesture = gestureOf(moments)
      if (gesture === null) return
      const { engine: e, place: at, light: lit } = now.current
      const late = performance.now() - free
      if (lit && !document.hidden && stage.moving && late < PATIENCE_MS) { timer = window.setTimeout(show, 120); return }
      waiting.current = []
      free = performance.now() + NEXT_MS
      if (!lit || document.hidden || stage.moving) return
      const rooms = e.rooms.get() ?? []
      const nameOf = (id: AgentId | undefined): string | undefined => {
        if (id === undefined) return undefined
        if (id.startsWith('t:')) return e.teammates?.find((t) => t.id === id.slice(2))?.name
        const p = e.panels.find((x) => x.rect.id === id.slice(2))
        return p === undefined ? undefined : panelName(p)
      }
      stage.play(gesture, at, (m, more) => {
        const title = m.itemId === undefined ? undefined : e.workItems.find((w) => w.id === m.itemId)?.title
        const roomOf = (id: string): string => rooms.find((r) => r.id === id)?.name ?? 'Another room'
        // On the floor it is said only of a card you cannot see: the others have the words beside them.
        const here = at.level !== 'floor' && at.roomId === m.roomId
        return { words: wordsOf(m, nameOf(m.agent), title, m.toRoom === undefined ? undefined : roomOf(m.toRoom)), more, ...(title === undefined ? {} : { title }), ...(here ? {} : { where: roomOf(m.roomId) }) }
      })
    }
    home.current = (from) => {
      stage.unfold()
      const { engine: e, place: to, light: lit } = now.current
      if (from === null || !lit || document.hidden || !(to.level === 'floor' || (to.level === 'room' && to.roomId === from.roomId))) return
      // Left before it was told: this tells it, or if it does not get there it is told as anything else is.
      const owed = waiting.current.filter((m) => m.kind === 'accepted' && m.itemId === from.itemId)
      waiting.current = waiting.current.filter((m) => !owed.includes(m))
      const title = e.workItems.find((w) => w.id === from.itemId)?.title
      const line = (): number => { const room = now.current.engine.rooms.get()?.find((r) => r.id === from.roomId); return room === undefined ? -1 : acceptedLine(room, from.itemId, talkOf(room)) }
      stage.fold(from.roomId, from.itemId, to, { words: wordsOf(from, undefined, title), more: 0, ...(title === undefined ? {} : { title }) }, line, (landed) => {
        if (landed || owed.length === 0) return
        waiting.current.push(...owed)
        if (timer === 0) timer = window.setTimeout(show, GATHER_MS)
      })
    }
    dark.current = () => stage.clear()
    play.current = (moments) => {
      if (moments.length === 0) return
      const { place: at } = now.current
      if (at.level === 'proof') for (const m of moments) if (m.kind === 'accepted' && m.itemId === at.itemId) accepted.current = { ...m, itemId: at.itemId }
      // The sound is at once and is one, whatever the camera is doing.
      const first = [...moments].sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind))[0]!
      sound(first.kind, () => now.current.when)
      waiting.current.push(...moments)
      if (timer === 0) { free = Math.max(free, performance.now()); timer = window.setTimeout(show, Math.max(GATHER_MS, free - performance.now())) }
    }
    const camera = root.querySelector('.one-stage'), set = new MutationObserver(() => { if (stage.moving) stage.leave() })
    if (camera !== null) set.observe(camera, { attributes: true, attributeFilter: ['data-moving'] })
    // The floor and a room's lists are scrolled without the camera setting off, and what was drawn stands still.
    const gone = (): void => stage.leave(), scrolled = (e: Event): void => { if (e.target instanceof Node) stage.leave(e.target) }
    // With the camera at rest nothing is being taken, and the slip may land.
    const hand = (): void => { if (stage.moving) stage.unfold() }
    const wheel = (): void => { hand(); if (now.current.place.level === 'floor') stage.leave() }
    root.addEventListener('wheel', wheel, { passive: true, capture: true })
    root.addEventListener('scroll', scrolled, { passive: true, capture: true })
    camera?.addEventListener('pointerdown', hand, { capture: true })
    window.addEventListener('resize', gone)
    return () => { stage.clear(); camera?.removeEventListener('pointerdown', hand, { capture: true }); root.removeEventListener('wheel', wheel, { capture: true }); root.removeEventListener('scroll', scrolled, { capture: true }); window.removeEventListener('resize', gone); set.disconnect(); clearTimeout(timer); waiting.current = []; play.current = () => {}; home.current = () => {} }
  }, [])

  // Turned off: what is up goes too.
  useEffect(() => { if (!light) dark.current() }, [light])

  // The record.
  const rooms = useRooms(engine.rooms)
  useEffect(() => {
    // Another workspace: its rooms are not news about these.
    if (heard.current.client !== engine.rooms) { heard.current = { client: engine.rooms, rooms: null, needs: null, up: new Map() }; dark.current(); waiting.current = [] }
    if (rooms === null) return
    const before = heard.current.rooms
    heard.current.rooms = rooms
    play.current(momentsBetween(before, rooms, Date.now()))
  }, [rooms, engine.rooms])

  // Before the page is drawn and before the camera flies: the sheet is where it was read, or where a pinch has left it.
  const was = useRef('')
  useLayoutEffect(() => {
    // The same place asked for again is not a way out of it.
    const key = JSON.stringify([place.level, 'roomId' in place ? place.roomId : null, 'itemId' in place ? place.itemId : 'panelId' in place ? place.panelId : null])
    if (key === was.current) return
    was.current = key
    const a = accepted.current
    accepted.current = null
    // Taken back while it was open: then it did not go anywhere.
    const stands = a !== null && handoverState(heard.current.rooms?.find((r) => r.id === a.roomId)?.handovers.find((h) => h.itemId === a.itemId)).stage === 'accepted'
    home.current(stands ? a : null)
  }, [place])

  // What needs you, and who stopped: read from the conversations, a little after they change.
  const chats = useChatsVersion(), asked = useRoomWaitings()
  const reading = useRef(0)
  useEffect(() => {
    const read = (): void => {
      reading.current = 0
      const h = heard.current, all = h.client.get()
      if (all === null) return
      // Nobody would see it or hear it, and it is the dearest thing here. Turned on again it is a first look.
      if (!now.current.light && now.current.when === 'off') { h.needs = null; h.up = new Map(); return }
      const out: Moment[] = [], at = Date.now()
      const r = hearNeeds(h.needs, all.flatMap((room) => needing(room.id, waitingFor(room, roomFacts(room)))), at)
      h.needs = r.needs
      out.push(...r.moments)
      const chat = new Set(now.current.engine.panels.filter(isChatPanel).map((p) => p.rect.id))
      const f = hearFailures(h.up, all.flatMap((room) => room.team.flatMap((seat): Seat[] =>
        seat.panelId === undefined || seat.lentTo !== undefined || !chat.has(seat.panelId) ? [] : [{ roomId: room.id, agent: seat.agentId, chat: chatOf(seat.panelId) }])), at)
      h.up = f.up
      out.push(...f.moments)
      play.current(out)
      if (r.next !== null && reading.current === 0) reading.current = window.setTimeout(read, Math.max(50, r.next - at))
    }
    if (reading.current === 0) reading.current = window.setTimeout(read, READ_MS)
  }, [chats, asked, rooms, off])
  useEffect(() => () => { clearTimeout(reading.current); reading.current = 0 }, [])

  return <><div ref={under} className="one-feel one-feel--under" aria-hidden="true" /><div ref={host} className="one-feel" aria-hidden="true" /></>
}
