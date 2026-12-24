import { useEffect, useRef, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@renderer/eight'
import { useApprovals, useChatsVersion } from '@renderer/chat/chat-store'
import { answerRequest, handoverState, standingEvents, waitingFor, type Room } from '@shared/rooms'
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
export function linesFor(room: Room, place: Place, planReady: boolean, asked: 'less' | 'always' | null, nameOf: (agent: string) => string): Line[] {
  const works = room.plan.map((w) => { const h = room.handovers.find((x) => x.itemId === w.itemId); return { itemId: w.itemId, h, s: handoverState(h) } })
  if (place.level === 'proof') {
    return works.some((w) => w.itemId === place.itemId && w.s.stage === 'deciding' && w.s.blocked === undefined) ? [{ id: 'proof', words: 'This change is not in your project yet. Accept puts it there.', at: '.proof .z8-sheet__acts' }] : []
  }
  if (place.level !== 'room') return []
  const lines: Line[] = []
  if (asked !== null) lines.push({ id: 'ask', words: `The agent waits until you answer.${asked === 'less' ? ' To be asked less, choose “Ask if risky”.' : ''}`, at: '.room__talk' })
  if (planReady) lines.push({ id: 'plan', words: 'Nothing is built until you press Start. You can change the plan first.', at: '.lead-plan__acts' })
  for (const { h, s } of works) {
    if (s.stuck || s.blocked !== undefined || s.agent === undefined) continue
    const breaker = s.breakers.at(-1)
    // It also goes back for a reader, for you, and for a clash with other work. Nobody broke it then.
    const why = standingEvents(h?.events ?? []).filter((e) => ['found', 'read', 'sent-back', 'updated'].includes(e.kind)).at(-1)
    if (s.stage === 'fixing' && why?.kind === 'found' && breaker !== undefined) lines.push({ id: 'fix', words: `${nameOf(breaker)} broke it, so it went back to ${nameOf(s.agent)}. This is what the checking is for.`, at: '.lead-plan' })
    if (s.stage === 'breaking') lines.push({ id: 'break', words: `${nameOf(s.agent)} did not build this. Its job is to break it.`, at: '.lead-plan' })
  }
  return lines
}

export function Hints({ engine, place, go, first }: PartProps & { first: First }): JSX.Element | null {
  // Not here: it was thrown away, or another workspace is open and it is still where it was. Either way there is nothing to say here.
  const room = engine.rooms.get()?.find((r) => r.id === first.roomId)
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
  const facts = roomFacts(room)
  const waiting = facts.requests.filter((r) => open.some((a) => a.requestId === r.id) && waitingFor(room, facts).some((w) => w.kind === 'request' && w.requestId === r.id))
  // A risky one is asked about under “Ask if risky” too.
  const asked = waiting.length === 0 ? null : room.rule === 'ask' && waiting.some((r) => answerRequest('ask-risky', r).who === 'rule') ? 'less' : 'always'
  const lines = here ? linesFor(room, place, planReady, asked, nameOf) : []
  const line = lines.find((l) => !first.said.includes(l.id))
  const works = room.plan.map((w) => ({ itemId: w.itemId, stage: handoverState(room.handovers.find((h) => h.itemId === w.itemId)).stage }))
  const accepted = works.filter((w) => w.stage === 'accepted').map((w) => w.itemId)

  // Said when what it was about is over. Stepping out to look at a screen is not that.
  const shown = useRef<{ place: string; ids: Set<HintId> }>({ place: '', ids: new Set() })
  const active = lines.map((l) => l.id).join(), where = JSON.stringify(place)
  useEffect(() => {
    if (shown.current.place !== where) shown.current = { place: where, ids: new Set() }
    const { ids } = shown.current
    // A more pressing line may stand in the place of one whose thing ends meanwhile. That one was said too.
    for (const id of ids) if (!active.split(',').includes(id)) { said(id); ids.delete(id) }
    if (line !== undefined) ids.add(line.id)
  }, [active, where, line?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // In the practice project a lead may cut the work in more than one: the name is there when all of it is.
  const done = accepted.length > 0 && (first.picture === undefined || works.every((w) => w.stage === 'accepted' || w.stage === 'dropped'))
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
