import { useMemo, useState, type JSX } from 'react'
import { Button, Choice } from '@renderer/eight'
import { useChatsVersion } from '@renderer/chat/chat-store'
import { ROOM_RULES, ROOM_RULE_WORDS, waitingFor, type AgentId, type Room } from '@shared/rooms'
import { useRoomWaitings } from '@renderer/rules/ask-room'
import type { PartProps } from '../contract'
import { LeadPlan } from '../lead/plan'
import { useRooms } from '../use-rooms'
import { goOnRoom, setRule, stopRoom } from './acts'
import { roomFacts, useLeftToYou } from './facts'
import { HandOver } from './HandOver'
import { Between } from './Between'
import { Team } from './Team'
import { going } from './still'
import { seatsOf } from './view'
import './room.css'

/**
 * M1112. One room. Their screens are in the middle, because the work is what
 * there is to see; what they say to each other and what they bring you is on
 * the right, and the lead's plan is on the left. No board: a column of cards
 * says where work stands and hides who is doing it.
 */
export default function RoomPart(props: PartProps): JSX.Element | null {
  const rooms = useRooms(props.engine.rooms)
  const { place } = props
  if (place.level === 'floor' || rooms === null) return null
  const room = rooms.find((r) => r.id === place.roomId)
  if (room === undefined) return <p className="room-gone">This room is gone.</p>
  return <OneRoom key={room.id} {...props} room={room} rooms={rooms} />
}

function OneRoom({ engine, go, shown, room, rooms }: PartProps & { room: Room; rooms: readonly Room[] }): JSX.Element {
  // The facts are read from the conversations, and those change without the room changing.
  const chats = useChatsVersion()
  const said = useRoomWaitings(), left = useLeftToYou()
  const waiting = useMemo(() => waitingFor(room, roomFacts(room)), [room, chats, said, left])
  const seats = seatsOf(room, waiting, going)
  const [handing, setHanding] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const mates = engine.teammates ?? []
  const name = (agent: AgentId): string => mates.find((t) => `t:${t.id}` === agent)?.name ?? 'An agent'
  const title = (itemId: string): string => engine.workItems.find((w) => w.id === itemId)?.title ?? 'Work that is gone'
  const act = async (did: Promise<string | null>): Promise<boolean> => {
    setBusy(true)
    try { const no = await did; setProblem(no); return no === null } finally { setBusy(false) }
  }
  const stopped = room.stopped !== undefined, on = stopped && seats.some((s) => s.panelId !== undefined && s.itemId !== undefined && going(s.panelId))
  const working = seats.some((s) => s.itemId !== undefined)
  const shared = { engine, room, name, title, act, busy, go }
  return (
    <div className="room" data-stopped={(stopped && !on) || undefined}>
      <section className="room__side" aria-label="The room">
        <header>
          <h1>{room.name}</h1>
          {room.goal.trim() !== '' && room.goal.trim() !== room.name && <p>{room.goal}</p>}
        </header>
        <Choice label="When this room asks you" value={room.rule} options={ROOM_RULES.map((id) => ({ id, label: ROOM_RULE_WORDS[id] }))} onChange={(rule) => { void act(setRule(engine, room.id, rule)) }} />
        <div className="room__plan"><LeadPlan engine={engine} roomId={room.id} /></div>
        {room.memory.length > 0 && (
          <div className="room__memory">
            <h2>What this room remembers</h2>
            <ul>{room.memory.slice(-3).reverse().map((n) => <li key={n.id}>{n.text}</li>)}</ul>
          </div>)}
        {stopped
          ? <div className="room__halt"><p>{on ? busy ? 'Stopping everybody.' : 'Somebody has not stopped yet.' : 'You stopped everybody here.'}</p>{on && !busy && <Button onClick={() => { void act(stopRoom(engine, room.id)) }}>Stop again</Button>}<Button look="main" disabled={busy} onClick={() => { void act(goOnRoom(engine, room.id)) }}>Go on</Button></div>
          : working && <Button className="room__stop" onClick={() => { void act(stopRoom(engine, room.id)) }}>Stop everybody</Button>}
      </section>
      <Team {...shared} seats={seats} shown={shown} onHand={setHanding} />
      <Between {...shared} waiting={waiting} onHand={setHanding} problem={problem} />
      {handing !== null && <HandOver {...shared} rooms={rooms} itemId={handing} onClose={() => setHanding(null)} />}
    </div>
  )
}
