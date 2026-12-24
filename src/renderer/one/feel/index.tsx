import { useEffect, useRef, type JSX } from 'react'
import { useChatsVersion, getChat } from '@renderer/chat/chat-store'
import { isChatPanel } from '@renderer/panels/panels'
import { panelName } from '@renderer/palette/panel-name'
import { useRoomWaitings } from '@renderer/rules/ask-room'
import { waitingFor, type AgentId, type Room } from '@shared/rooms'
import type { PartProps } from '../contract'
import { roomFacts } from '../room/facts'
import { useSetting } from '../settings/use-setting'
import { useRooms } from '../use-rooms'
import { gestureOf, hearNeeds, momentsBetween, needing, RANK, wordsOf, type Moment, type Needs } from './moments'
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

/** Ended by itself, and not well. Stopped by a person it has no code, or a signal. */
const failed = (panelId: string): boolean => { const s = getChat(panelId).snapshot; return s?.status === 'exited' && typeof s.exitCode === 'number' && s.exitCode !== 0 }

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
  const heard = useRef<{ client: typeof engine.rooms; rooms: Room[] | null; needs: Needs | null; working: Map<AgentId, boolean> }>({ client: engine.rooms, rooms: null, needs: null, working: new Map() })
  const waiting = useRef<Moment[]>([])
  const play = useRef<(moments: Moment[]) => void>(() => {})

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
        const here = at.level === 'floor' || at.roomId === m.roomId
        return { words: wordsOf(m, nameOf(m.agent), title), more, ...(title === undefined ? {} : { title }), ...(here ? {} : { where: rooms.find((r) => r.id === m.roomId)?.name ?? 'Another room' }) }
      })
    }
    play.current = (moments) => {
      if (moments.length === 0) return
      // The sound is at once and is one, whatever the camera is doing.
      const first = [...moments].sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind))[0]!
      sound(first.kind, now.current.when)
      waiting.current.push(...moments)
      if (timer === 0) { free = Math.max(free, performance.now()); timer = window.setTimeout(show, Math.max(GATHER_MS, free - performance.now())) }
    }
    const camera = root.querySelector('.one-stage'), set = new MutationObserver(() => { if (stage.moving) stage.leave() })
    if (camera !== null) set.observe(camera, { attributes: true, attributeFilter: ['data-moving'] })
    return () => { set.disconnect(); clearTimeout(timer); waiting.current = []; play.current = () => {}; stage.clear() }
  }, [])

  // The record.
  const rooms = useRooms(engine.rooms)
  useEffect(() => {
    // Another workspace: its rooms are not news about these.
    if (heard.current.client !== engine.rooms) heard.current = { client: engine.rooms, rooms: null, needs: null, working: new Map() }
    if (rooms === null) return
    const before = heard.current.rooms
    heard.current.rooms = rooms
    play.current(momentsBetween(before, rooms, Date.now()))
  }, [rooms, engine.rooms])

  // What needs you, and who stopped: read from the conversations, a little after they change.
  const chats = useChatsVersion(), asked = useRoomWaitings()
  const reading = useRef(0)
  useEffect(() => {
    const read = (): void => {
      reading.current = 0
      const h = heard.current, all = h.client.get()
      if (all === null) return
      const out: Moment[] = [], at = Date.now()
      const r = hearNeeds(h.needs, all.flatMap((room) => needing(room.id, waitingFor(room, roomFacts(room)))), at)
      h.needs = r.needs
      out.push(...r.moments)
      const { panels } = now.current.engine, chat = new Set(panels.filter(isChatPanel).map((p) => p.rect.id)), working = new Map<AgentId, boolean>()
      for (const room of all) for (const seat of room.team) {
        if (seat.panelId === undefined || seat.lentTo !== undefined || !chat.has(seat.panelId)) continue
        const down = failed(seat.panelId)
        // Seen at work before: one that was down when it was first looked at did not go down now.
        if (down && h.working.get(seat.agentId) === true) out.push({ kind: 'failed', roomId: room.id, agent: seat.agentId, at })
        working.set(seat.agentId, !down)
      }
      h.working = working
      play.current(out)
      if (r.next !== null && reading.current === 0) reading.current = window.setTimeout(read, Math.max(50, r.next - at))
    }
    if (reading.current === 0) reading.current = window.setTimeout(read, READ_MS)
  }, [chats, asked, rooms])
  useEffect(() => () => { clearTimeout(reading.current); reading.current = 0 }, [])

  return <><div ref={under} className="one-feel one-feel--under" aria-hidden="true" /><div ref={host} className="one-feel" aria-hidden="true" /></>
}
