import { handoverState, standingEvents, type Room } from '@shared/rooms'
import type { Place } from '../contract'
import type { HintId } from './progress'

/** M1293. What could be said at a first meeting, and where. Kept apart from the drawing, so that a check can ask for every state. */
export interface Line { id: HintId; /** What it is about: a line is over when this is. */ about: string; words: string; /** Where it stands, inside the level you are at. */ at: string }

/** What is happening in the room now that could be said something about, the most pressing first. */
export function linesFor(room: Room, place: Place, planReady: boolean, asked: 'less' | 'always' | null, nameOf: (agent: string) => string): Line[] {
  const works = room.plan.map((w) => { const h = room.handovers.find((x) => x.itemId === w.itemId); return { itemId: w.itemId, h, s: handoverState(h) } })
  if (place.level === 'proof') {
    return works.some((w) => w.itemId === place.itemId && w.s.stage === 'deciding' && w.s.blocked === undefined) ? [{ id: 'proof', about: `proof ${place.itemId}`, words: 'This change is not in your project yet. Accept puts it there.', at: '.proof .z8-sheet__acts' }] : []
  }
  if (place.level !== 'room') return []
  const lines: Line[] = []
  if (asked !== null) lines.push({ id: 'ask', about: 'ask', words: `The agent waits until you answer.${asked === 'less' ? ' To be asked less, choose “Ask if risky”.' : ''}`, at: '.room__talk' })
  if (planReady) lines.push({ id: 'plan', about: 'plan', words: 'Nothing is built until you press Start. You can change the plan first.', at: '.lead-plan__acts' })
  for (const { itemId, h, s } of works) {
    if (s.stuck || s.blocked !== undefined || s.agent === undefined) continue
    // It also goes back for a reader, for you, and for a clash with other work. Nobody broke it then.
    const why = standingEvents(h?.events ?? []).filter((e) => ['found', 'read', 'sent-back', 'updated'].includes(e.kind)).at(-1)
    if (s.stage === 'fixing' && why?.kind === 'found') lines.push({ id: 'fix', about: `fix ${itemId}`, words: `${nameOf(why.agent)} broke it, so it went back to ${nameOf(s.agent)}. This is what the checking is for.`, at: '.lead-plan' })
    if (s.stage === 'breaking') lines.push({ id: 'break', about: `break ${itemId}`, words: `${nameOf(s.agent)} did not build this. Its job is to break it.`, at: '.lead-plan' })
  }
  return lines
}

/** Everything that could be said wherever you were, by what it is about: so a line is over when its thing is, and not when you look away. */
export function stillSo(room: Room, planReady: boolean, asked: 'less' | 'always' | null): string[] {
  const at: Place[] = [{ level: 'room', roomId: room.id }, ...room.plan.map((w): Place => ({ level: 'proof', roomId: room.id, itemId: w.itemId }))]
  return at.flatMap((place) => linesFor(room, place, planReady, asked, (a) => a)).map((l) => l.about)
}
