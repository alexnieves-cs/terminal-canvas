import { sameReviewIdentity, type ReviewIdentity } from '../review-identity'
import { HANDOVER_EVENTS_MAX, type AgentId, type HandoverEvent, type HandoverMerge, type HandoverStage, type RoomHandover, type RoomResult } from './types'

/**
 * M1030. THE HANDOVER: one agent builds, a different one tries to break it,
 * the builder fixes, a third reads it cold, then you or the room's rule
 * decide.
 *
 * Four things hold for every sequence of events, and `verify:rooms` walks
 * random ones to show it:
 *
 * - **Nobody checks their own work.** An agent that ever built or fixed a
 *   piece cannot break or read it, one that tried to break it cannot build or
 *   read it, and one that read it cannot build or break it.
 * - **No evidence, no step.** A build needs a change git can name. "I could
 *   not break it" needs a check this app watched pass, started after the
 *   breaker took it. A read needs what the reader said. Accepted needs the
 *   merge.
 * - **Evidence is about one exact change.** When the work moves after it was
 *   checked, it goes back to be checked (`changed`).
 * - **The record is what happened.** `applyEvent` refuses with a sentence; it
 *   never guesses, and never skips. The same function reads a stored handover
 *   back (`parse.ts`), so a hand-edited file cannot claim a stage it has no
 *   evidence for.
 */

/** Times a piece may come back broken before the room stops and asks you. */
export const ROUNDS_MAX = 3

/** What `review-identity.ts` hashes when a folder holds no change at all: SHA-256 of nothing. */
const NO_CHANGE = 'e3b0c44298fc1c149afbf4c8996fb924'

export interface HandoverState {
  stage: HandoverStage
  /** Who has it now. Absent: nobody does, and somebody must be given it (or it is yours to decide). */
  agent?: AgentId
  /** When this stage, or this agent's go at it, began. Evidence older than this is not theirs. */
  since: number
  /** The change under discussion. Absent until something was built. */
  change?: ReviewIdentity
  builders: AgentId[]
  breakers: AgentId[]
  readers: AgentId[]
  /** What is wrong with it, while it is being fixed. */
  finding?: string
  /** Times it has come back broken since you last stepped in. */
  rounds: number
  /** Came back too often: it waits for you. */
  stuck: boolean
  accepted?: { by: 'you' | 'rule'; merged: HandoverMerge; /** The steps that had not happened when you accepted it. */ skipped: HandoverStage[] }
}

/** What each stage needs before it is over, in words a surface can show. */
export const STAGE_NEEDS: Record<HandoverStage, string> = {
  building: 'A change that git can see, from the agent building it',
  breaking: 'A way to break it, or a check that passes on exactly this change, from an agent who did not build it',
  fixing: 'A new change that answers what was found',
  reading: 'What an agent who has neither built it nor tried to break it thinks after reading exactly this change',
  deciding: 'Your answer, or the room\'s rule',
  accepted: 'Nothing. It is merged',
  dropped: 'Nothing. It was dropped'
}

const START: HandoverState = { stage: 'building', since: 0, builders: [], breakers: [], readers: [], rounds: 0, stuck: false }

const yes = <T>(value: T): RoomResult<T> => ({ ok: true, value })
const no = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })
const plus = (xs: readonly AgentId[], x: AgentId): AgentId[] => (xs.includes(x) ? [...xs] : [...xs, x])

/** Why this agent may not have the work at this stage, or null. */
export function independenceProblem(s: HandoverState, agent: AgentId, stage: HandoverStage = s.stage): string | null {
  const built = s.builders.includes(agent), broke = s.breakers.includes(agent), read = s.readers.includes(agent)
  if (stage === 'building' || stage === 'fixing') return broke ? 'It tried to break this, so it cannot build it' : read ? 'It read this, so it cannot build it' : null
  if (stage === 'breaking') return built ? 'It built this, so it cannot be the one to break it' : read ? 'It read this, so it cannot be the one to break it' : null
  if (stage === 'reading') return built ? 'It built this, so it cannot read it cold' : broke ? 'It tried to break this, so it cannot read it cold' : null
  return stage === 'deciding' ? 'This is waiting for a decision, not for an agent' : 'This is finished'
}

const finished = (s: HandoverState): boolean => s.stage === 'accepted' || s.stage === 'dropped'

const WRONG: Record<'built' | 'found' | 'held' | 'fixed' | 'read', HandoverStage> = { built: 'building', found: 'breaking', held: 'breaking', fixed: 'fixing', read: 'reading' }

/** One event on a state. `undone` is not here: it is about the list, not the state. */
function step(s: HandoverState, e: Exclude<HandoverEvent, { kind: 'undone' }>): RoomResult<HandoverState> {
  if (finished(s)) return no(s.stage === 'accepted' ? 'It is already merged' : 'It was dropped')
  switch (e.kind) {
    case 'assigned': {
      const why = independenceProblem(s, e.agent)
      if (why !== null) return no(why)
      if (s.stuck && e.by !== 'you') return no(`It came back broken ${s.rounds} times, so it waits for you`)
      return yes({ ...s, agent: e.agent, since: e.at, ...(e.by === 'you' ? { rounds: 0, stuck: false } : {}) })
    }
    case 'changed': {
      if (s.change === undefined || s.stage === 'building' || s.stage === 'fixing') return no('Nothing has been handed over for a check, so nothing went stale')
      if (sameReviewIdentity(s.change, e.change)) return no('It is the same change that was checked')
      const builders = e.agent === undefined ? s.builders : plus(s.builders, e.agent)
      const keep = s.stage === 'breaking' && s.agent !== undefined && s.agent !== e.agent
      const { agent: _a, ...rest } = s
      return yes({
        ...rest, stage: 'breaking', since: e.at, change: e.change, builders,
        // Whoever changed it is a builder now, whatever they were before.
        breakers: s.breakers.filter((a) => a !== e.agent), readers: s.readers.filter((a) => a !== e.agent),
        ...(keep ? { agent: s.agent } : {})
      })
    }
    case 'sent-back':
      if (s.stage !== 'deciding') return no('It is not waiting for your decision')
      if (e.words.trim() === '') return no('Say what is wrong, so the builder knows what to fix')
      return yes(back({ ...s, rounds: 0 }, e.at, e.words))
    case 'accepted': {
      if (s.change === undefined) return no('Nothing has been built yet')
      if (!sameReviewIdentity(s.change, e.change)) return no('It changed after it was checked')
      if (e.merged.sha === '' || e.merged.into === '') return no('It has not been merged')
      if (e.by === 'rule') {
        if (s.stage !== 'deciding') return no('Only work that was broken, fixed and read can be accepted by a rule')
        if (e.rule === 'ask') return no('This room asks you')
        if (e.rule !== 'go' && (e.risk === 'high' || e.risk === 'unknown')) return no(e.risk === 'high' ? 'It is risky, so it is yours to decide' : 'What it did was not recorded, so it is yours to decide')
      }
      const skipped: HandoverStage[] = s.stage === 'deciding' ? [] : s.stage === 'reading' ? ['reading'] : ['breaking', 'reading']
      const { agent: _a, ...rest } = s
      return yes({ ...rest, stage: 'accepted', since: e.at, stuck: false, accepted: { by: e.by, merged: { ...e.merged }, skipped } })
    }
    case 'dropped': {
      const { agent: _a, ...rest } = s
      return e.why.trim() === '' ? no('Say why it was dropped') : yes({ ...rest, stage: 'dropped', since: e.at, stuck: false })
    }
    default: {
      if (s.stage !== WRONG[e.kind]) return no(`It is at another step: ${s.stage}`)
      if (s.agent !== e.agent) return no(s.agent === undefined ? 'Nobody has been given this yet' : 'Another agent has this')
      const why = independenceProblem(s, e.agent)
      if (why !== null) return no(why)
      if (e.kind === 'built' || e.kind === 'fixed') {
        if (e.change.content === NO_CHANGE) return no('Nothing was changed')
        if (e.kind === 'fixed' && sameReviewIdentity(s.change, e.change)) return no('It is the same change that was found broken')
        const { agent: _a, finding: _f, ...rest } = s
        return yes({ ...rest, stage: 'breaking', since: e.at, change: e.change, builders: plus(s.builders, e.agent), stuck: false })
      }
      if (!sameReviewIdentity(s.change, e.change)) return no('That is about a different change from the one handed over')
      if (e.kind === 'found') {
        if (e.finding.trim() === '') return no('Say how it breaks')
        return yes({ ...back(s, e.at, e.finding), breakers: plus(s.breakers, e.agent) })
      }
      if (e.kind === 'held') {
        const newest = new Map(e.checks.map((c) => [c.command, c]))
        for (const c of e.checks) if (c.at > (newest.get(c.command)?.at ?? 0)) newest.set(c.command, c)
        const runs = [...newest.values()]
        if (runs.length === 0) return no('Nothing was run, so nothing shows it holds')
        if (runs.some((c) => c.command.trim() === '' || !sameReviewIdentity(c.tested, s.change))) return no('A check ran on a different change')
        if (runs.some((c) => c.at < s.since)) return no('A check ran before the breaker had it')
        if (runs.some((c) => c.exitCode !== 0)) return no('A check failed, so it does not hold')
        const { agent: _a, ...rest } = s
        return yes({ ...rest, stage: 'reading', since: e.at, breakers: plus(s.breakers, e.agent) })
      }
      if (e.said.trim() === '') return no('Say what you think after reading it')
      const readers = plus(s.readers, e.agent)
      if (!e.clean) return yes({ ...back(s, e.at, e.said), readers })
      const { agent: _a, ...rest } = s
      return yes({ ...rest, stage: 'deciding', since: e.at, readers })
    }
  }
}

/** Back to whoever built it last; to nobody once it has come back too often, until you give it to somebody. */
function back(s: HandoverState, at: number, finding: string): HandoverState {
  const rounds = s.rounds + 1
  const agent = s.builders[s.builders.length - 1]
  const { agent: _a, ...rest } = s
  const stuck = rounds >= ROUNDS_MAX
  return { ...rest, stage: 'fixing', since: at, finding, rounds, stuck, ...(agent === undefined || stuck ? {} : { agent }) }
}

type Live = Exclude<HandoverEvent, { kind: 'undone' }>

/** The events that still stand: each `undone` takes back the newest one before it. */
export function standingEvents(events: readonly HandoverEvent[]): Live[] {
  const out: Live[] = []
  for (const e of events) if (e.kind === 'undone') out.pop(); else out.push(e)
  return out
}

/** Why the newest step cannot be taken back, or null. */
export function undoProblem(events: readonly HandoverEvent[], by: 'lead' | 'you'): string | null {
  const last = standingEvents(events).pop()
  if (last === undefined) return 'Nothing has happened to take back'
  if (last.kind === 'accepted') return 'It is merged. Undoing that is a change of its own'
  if (last.kind === 'changed') return 'The work did change, so that cannot be taken back'
  // The lead takes back its own moves. Taking back what a breaker found would be hiding it.
  if (by === 'lead' && !((last.kind === 'assigned' || last.kind === 'dropped') && last.by === 'lead')) return 'Only you can take that back'
  return null
}

function fold(events: readonly HandoverEvent[]): RoomResult<HandoverState> {
  let s = START
  for (const e of standingEvents(events)) {
    const next = step(s, e)
    if (!next.ok) return next
    s = next.value
  }
  return yes(s)
}

/** Where the work stands. The events were accepted one by one, so they fold; a list that does not is read as not started. */
export function handoverState(h: Pick<RoomHandover, 'events'>): HandoverState {
  const r = fold(h.events)
  return r.ok ? r.value : START
}

/** The only way an event joins a handover. */
export function applyEvent(h: RoomHandover, e: HandoverEvent): RoomResult<RoomHandover> {
  const last = h.events[h.events.length - 1]
  if (!Number.isFinite(e.at) || (last !== undefined && e.at < last.at)) return no('That happened before the step it answers')
  // The ends still land on a full record: a merge that happened is never refused for room.
  if (h.events.length >= HANDOVER_EVENTS_MAX && e.kind !== 'accepted' && e.kind !== 'dropped') return no('This has gone back and forth too long. Drop it, or accept it yourself')
  if (e.kind === 'undone') {
    const why = undoProblem(h.events, e.by)
    if (why !== null) return no(why)
  } else {
    const r = step(handoverState(h), e)
    if (!r.ok) return r
  }
  return yes({ workId: h.workId, events: [...h.events, e] })
}

/** A stored list, event by event through the same door; the reason when one could not have happened. */
export function replay(workId: string, events: readonly HandoverEvent[]): RoomResult<RoomHandover> {
  let h: RoomHandover = { workId, events: [] }
  for (const e of events) {
    const r = applyEvent(h, e)
    if (!r.ok) return r
    h = r.value
  }
  return yes(h)
}

export const handoverOpen = (s: HandoverState): boolean => !finished(s)

/** Who in this list could take it now, those who have not seen it first. */
export function whoCouldTake(s: HandoverState, agents: readonly AgentId[]): AgentId[] {
  const seen = new Set([...s.builders, ...s.breakers, ...s.readers])
  return agents.filter((a) => independenceProblem(s, a) === null).sort((a, b) => Number(seen.has(a)) - Number(seen.has(b)))
}
