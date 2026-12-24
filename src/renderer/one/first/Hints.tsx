import { useEffect, useRef, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@renderer/eight'
import { useApprovals, useChatsVersion } from '@renderer/chat/chat-store'
import { handoverState, waitingFor, type Room } from '@shared/rooms'
import type { PartProps, Place } from '../contract'
import { deskFor, useDesk } from '../lead/desk-for'
import { roomFacts } from '../room/facts'
import { firstIsOver, said, type First, type HintId } from './progress'
import { SeeIt } from './SeeIt'

/**
 * M1293. ONE LINE AT EACH FIRST MEETING, in the first room only: the plan, a
 * permission, an agent that breaks another's work, the proof. Each stands
 * beside the thing it is about, for as long as that thing is there, and then
 * never again. Nothing waits for it and there is nothing to close.
 */
interface Line { id: HintId; words: string; /** Where it stands, inside the level you are at. */ at: string }

/** What is happening in the room now that could be said something about, the most pressing first. */
export function linesFor(room: Room, place: Place, planReady: boolean, asked: boolean, nameOf: (agent: string) => string): Line[] {
  const works = room.plan.map((w) => ({ itemId: w.itemId, s: handoverState(room.handovers.find((h) => h.itemId === w.itemId)) }))
  if (place.level === 'proof') {
    return works.some((w) => w.itemId === place.itemId && w.s.stage === 'deciding') ? [{ id: 'proof', words: 'Nothing in your project has changed yet. Accept puts this change there.', at: '.proof .z8-sheet__acts' }] : []
  }
  if (place.level !== 'room') return []
  const lines: Line[] = []
  if (asked) lines.push({ id: 'ask', words: `The agent waits until you answer.${room.rule === 'ask' ? ' To be asked less, choose “Ask if risky”.' : ''}`, at: '.room__brought' })
  if (planReady) lines.push({ id: 'plan', words: 'Nothing is built until you press Start. You can change the plan first.', at: '.lead-plan__acts' })
  for (const { s } of works) {
    if (s.stuck || s.blocked !== undefined || s.agent === undefined) continue
    const breaker = s.breakers.at(-1)
    if (s.stage === 'fixing' && breaker !== undefined) lines.push({ id: 'fix', words: `${nameOf(breaker)} broke it, so it went back to ${nameOf(s.agent)}. This is what the checking is for.`, at: '.lead-plan' })
    if (s.stage === 'breaking') lines.push({ id: 'break', words: `${nameOf(s.agent)} did not build this. Its job is to break it.`, at: '.lead-plan' })
  }
  return lines
}

export function Hints({ engine, place, go, first }: PartProps & { first: First }): JSX.Element | null {
  const rooms = engine.rooms.get()
  const room = rooms?.find((r) => r.id === first.roomId)
  // A room that was closed or thrown away has nothing left to explain.
  const gone = rooms !== null && room === undefined
  useEffect(() => { if (gone) firstIsOver() }, [gone])
  return room === undefined ? null : <InRoom engine={engine} place={place} go={go} shown first={first} room={room} />
}

function InRoom({ engine, place, go, first, room }: PartProps & { first: First; room: Room }): JSX.Element | null {
  useChatsVersion()
  const open = useApprovals()
  const { drafts } = useDesk(deskFor(engine))
  const [seeing, setSeeing] = useState(false)
  const here = place.level !== 'floor' && place.roomId === room.id
  const nameOf = (agent: string): string => engine.teammates?.find((t) => `t:${t.id}` === agent)?.name ?? 'Another agent'
  const planReady = drafts.some((d) => d.roomId === room.id && d.state === 'ready' && d.starting !== true)
  // One you have just answered is still in the facts until the agent has heard it.
  const asked = waitingFor(room, roomFacts(room)).some((w) => w.kind === 'request' && open.some((a) => a.requestId === w.requestId))
  const lines = here ? linesFor(room, place, planReady, asked, nameOf) : []
  const line = lines.find((l) => !first.said.includes(l.id))
  const accepted = room.handovers.filter((h) => handoverState(h).stage === 'accepted').map((h) => h.itemId)

  // Said when what it was about is over. Stepping out to look at a screen is not that.
  const shown = useRef<{ id: HintId; place: string } | null>(null)
  const active = lines.map((l) => l.id).join(), where = JSON.stringify(place)
  useEffect(() => {
    const was = shown.current
    if (was !== null && was.place === where && !active.split(',').includes(was.id)) { said(was.id); shown.current = null }
    if (line !== undefined) shown.current = { id: line.id, place: where }
  }, [active, where, line?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const done = accepted.length > 0
  useEffect(() => { if (done && first.picture === undefined) firstIsOver() }, [done, first.picture])

  if (seeing && first.picture !== undefined) return <SeeIt dir={first.picture} onClose={() => { setSeeing(false); firstIsOver() }} onOwn={() => { setSeeing(false); firstIsOver(); go({ level: 'floor' }); setTimeout(() => document.querySelector<HTMLElement>('.one .z8-prompt textarea')?.focus({ preventScroll: true }), 0) }} />
  if (!here) return null
  // The change itself is the last thing to meet, and it is drawn only when asked: that runs the project's own script.
  if (done && first.picture !== undefined && (place.level === 'room' || (place.level === 'proof' && accepted.includes(place.itemId)))) {
    return <Beside at={place.level === 'proof' ? '.proof .z8-sheet__acts' : '.lead-plan'}>Your change is in the project now. <Button look="main" onClick={() => setSeeing(true)}>See it working</Button></Beside>
  }
  return line === undefined ? null : <Beside key={line.id} at={line.at}>{line.words}</Beside>
}

/**
 * Drawn inside the thing it is about, so that it takes room there and covers
 * nothing. That thing belongs to another part and comes and goes with it: a
 * sheet arrives after its receipt is read, a plan is drawn again. So it is
 * looked for while there is something to say, and at no other time.
 */
function Beside({ at, children }: { at: string; children: React.ReactNode }): JSX.Element | null {
  const [host, setHost] = useState<Element | null>(null)
  useEffect(() => {
    const look = (): void => setHost(document.querySelector(`.one-layer[data-here] ${at}`))
    look()
    const again = setInterval(look, 200)
    return () => clearInterval(again)
  }, [at])
  return host === null ? null : createPortal(<p className="one-hint" role="status">{children}</p>, host)
}
