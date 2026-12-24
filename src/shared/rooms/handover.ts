import { runCovers } from '../accept-rules'
import { sameReviewIdentity, type ReviewIdentity } from '../review-identity'
import { parseHandoverEvent } from './events'
import { HANDOVER_EVENTS_MAX, isAgentId, type AgentId, type HandoverCheck, type HandoverEvent, type HandoverMerge, type HandoverStage, type RoomHandover, type RoomResult } from './types'

/**
 * M1030. THE HANDOVER: one agent builds, a different one tries to break it,
 * it goes back to be fixed, a third reads it cold, then you or the room's rule
 * decide.
 *
 * Five things hold for every sequence of events, and `verify:rooms` walks
 * random ones to show it:
 *
 * - **Nobody checks their own work.** An agent takes a side the moment it is
 *   GIVEN the work, not when it reports, and keeps it for the life of the
 *   piece. Taking a step back does not give the side back: it may have
 *   written half of it. An agent known to have edited the work is a builder,
 *   whatever it was before. When nobody knows who edited it, everybody who has
 *   had it is one.
 * - **No evidence, no step.** A build needs a change git can see. "I could not
 *   break it" needs every check the task declares, and at least one, started
 *   after the breaker took it and passed on exactly this change. A read needs
 *   what the reader said. Accepted needs the merge.
 * - **Evidence is about one exact change.** When the work moves after it was
 *   checked, it goes back to be checked (`changed`, `updated`).
 * - **Nobody holds work they were not given.** A piece that comes back is
 *   nobody's until it is given again; `builder` says who built it last. The
 *   builder may be busy, lent out or gone, and only the room knows.
 * - **The record is what happened.** `applyEvent` refuses with a sentence; it
 *   never guesses, and never skips. The same function reads a stored handover
 *   back, so a hand-edited file cannot claim a stage it has no evidence for.
 *
 * What it cannot see: who typed in the lane, or that anybody did. Whoever runs
 * the agents reports `changed`, with the agent they saw when they saw one.
 * While a builder has the work every edit is taken for the builder's, unless
 * the report names another agent.
 */

/** Times a piece may come back broken before the room stops and asks you. */
export const ROUNDS_MAX = 3

/** A folder with no change in it: `EMPTY_REVIEW_CONTENT` in `main/review-identity.ts`, which hashes with node. Held equal by `handover.evidence.1`. */
export const NO_CHANGE = '6e340b9cffb37a989ca544e6bb780a2c'

export interface HandoverState {
  stage: HandoverStage
  /** Who has it now. Absent: somebody must be given it, or it is yours to decide. */
  agent?: AgentId
  /** When this stage, or this agent's go at it, began. Evidence older than this is not theirs. */
  since: number
  /** The change under discussion. Absent until something was built. */
  change?: ReviewIdentity
  /** Who built or fixed it last: the first one to ask when it comes back. */
  builder?: AgentId
  builders: AgentId[]
  breakers: AgentId[]
  readers: AgentId[]
  /** What is wrong with it, while it is being fixed. */
  findings: string[]
  /** The other branch was brought in and clashed. Keeping this side's version is an answer too, so its builder may change nothing. */
  settle?: true
  /** Times it has come back broken since you last stepped in. */
  rounds: number
  /** Came back too often: it waits for you. */
  stuck: boolean
  /** Why it cannot go on: it waits for you. */
  blocked?: string
  accepted?: { by: 'you' | 'rule' | 'outside'; merged: HandoverMerge; /** The steps that had not happened when it was accepted. */ skipped: HandoverStage[] }
}

/** What each stage needs before it is over, in words a surface can show. */
export const STAGE_NEEDS: Record<HandoverStage, string> = {
  building: 'A change that git can see, from the agent building it',
  breaking: 'A way to break it, or the task\'s checks passing on exactly this change, from an agent who did not build it',
  fixing: 'A new change that answers what was found',
  reading: 'What an agent who has neither built it nor tried to break it thinks after reading exactly this change',
  deciding: 'Your answer, or the room\'s rule',
  accepted: 'Nothing. It is merged',
  dropped: 'Nothing. It was dropped'
}

const START: HandoverState = { stage: 'building', since: 0, builders: [], breakers: [], readers: [], findings: [], rounds: 0, stuck: false }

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

export const handoverOpen = (s: HandoverState): boolean => s.stage !== 'accepted' && s.stage !== 'dropped'

const AT: Record<'built' | 'found' | 'held' | 'fixed' | 'read', HandoverStage> = { built: 'building', found: 'breaking', held: 'breaking', fixed: 'fixing', read: 'reading' }
const LEFT: Record<HandoverStage, HandoverStage[]> = { building: ['building', 'breaking', 'reading'], breaking: ['breaking', 'reading'], fixing: ['fixing', 'breaking', 'reading'], reading: ['reading'], deciding: [], accepted: [], /* How far it had come is gone, so nothing is claimed for it. */ dropped: ['breaking', 'reading'] }

type Live = Exclude<HandoverEvent, { kind: 'undone' }>

/** The next stage, held by nobody, with whatever blocked it over. */
function onTo(s: HandoverState, stage: HandoverStage, at: number, more: Partial<HandoverState> = {}): HandoverState {
  const { agent: _a, blocked: _b, settle, ...rest } = s
  return { ...rest, ...(settle === true && stage === s.stage ? { settle } : {}), stage, since: at, stuck: false, ...more }
}

const back = (s: HandoverState, at: number, findings: string[], rounds = s.rounds + 1): HandoverState => onTo(s, 'fixing', at, { findings, rounds, stuck: rounds >= ROUNDS_MAX })

/** Whether the run was about this change. Two identities from one commit are comparable, so there they must also agree. */
const isAbout = (c: HandoverCheck, change: ReviewIdentity | undefined): boolean =>
  sameReviewIdentity(c.change, change) && (c.tested.base !== c.change.base || sameReviewIdentity(c.tested, c.change))

/** Why these runs do not show that it holds, or null. */
function heldProblem(s: HandoverState, checks: readonly HandoverCheck[], required: readonly string[], at: number, notTheirs: (panelId: string) => boolean): string | null {
  // An unrelated green command would do, if this were let through.
  if (required.length === 0) return 'The task names no check, so nothing can show it holds'
  if (checks.length === 0) return 'Nothing was run, so nothing shows it holds'
  for (const c of checks) {
    if (!isAbout(c, s.change)) return `${c.command} ran on a different change`
    if (c.startedAt < s.since) return `${c.command} was started before the breaker had it`
    if (c.at < c.startedAt || c.at > at) return `${c.command} has not ended yet`
    if (notTheirs(c.panelId)) return `${c.command} was run by another agent on this work`
    if (c.exitCode !== 0) return `${c.command} failed, so it does not hold`
  }
  const missing = required.find((r) => !checks.some((c) => runCovers(c.command, r.split(/\s+/).join(' ')) || c.command === r))
  return missing === undefined ? null : `${missing} has not been run on its own, and the task asks for it`
}

/** One event on a state. `undone` is not here: it is about the list, not the state. */
function step(s: HandoverState, e: Live, notTheirs: (panelId: string) => boolean, alias?: AgentId, newPanel = false): RoomResult<HandoverState> {
  // Git was asked, not us: work that was dropped here and merged elsewhere is merged.
  const mergedAnyway = s.stage === 'dropped' && e.kind === 'accepted' && e.by === 'outside'
  if (!handoverOpen(s) && !mergedAnyway) return no(s.stage === 'accepted' ? 'It is already merged' : 'It was dropped')
  const waits = s.stuck || s.blocked !== undefined
  switch (e.kind) {
    case 'assigned': {
      const why = independenceProblem(s, e.agent)
      if (why !== null) return no(why)
      if (waits && e.by !== 'you') return no(s.stuck ? `It came back broken ${s.rounds} times, so it waits for you` : 'It is blocked, so it waits for you')
      const side = s.stage === 'breaking' ? 'breakers' : s.stage === 'reading' ? 'readers' : 'builders'
      return yes(onTo(s, s.stage, e.at, { agent: e.agent, [side]: plus(s[side], e.agent), ...(e.by === 'you' ? { rounds: 0 } : {}) }))
    }
    case 'changed': {
      const mine = e.by === 'you'
      // Nobody was seen doing it: it may have been anybody who has had it.
      const who = mine ? [] : e.agent === undefined ? [...s.breakers, ...s.readers] : alias === undefined ? [e.agent] : [e.agent, alias]
      const sides = { builders: who.reduce(plus, s.builders), breakers: s.breakers.filter((a) => !who.includes(a)), readers: s.readers.filter((a) => !who.includes(a)) }
      if (s.stage === 'building' || s.stage === 'fixing') {
        if (mine) return e.change.content === NO_CHANGE ? no('Nothing was changed') : sameReviewIdentity(s.change, e.change) ? no('It is the same change') : yes(onTo(s, 'breaking', e.at, { change: e.change, findings: [], rounds: 0 }))
        if (e.agent === undefined && s.agent === undefined && s.builders.length === 0) return no('Nobody has started it')
        // The holder is meant to be changing it. Anybody else has just become a builder.
        if (!newPanel && alias === undefined && s.agent !== undefined && (e.agent ?? s.agent) === s.agent) return no('It is being worked on, so of course it changes')
        // Told again, it would only fill the record. A panel nobody knew it had is news.
        return !newPanel && who.every((a) => s.builders.includes(a)) ? no('That is already known') : yes({ ...s, ...sides })
      }
      if (sameReviewIdentity(s.change, e.change)) return no('It is the same change that was checked')
      const keep = s.stage === 'breaking' && s.agent !== undefined && !who.includes(s.agent)
      // Only you answer what waits for you: an edit by an agent leaves it waiting.
      const waiting = mine ? { rounds: 0 } : { stuck: s.stuck, ...(s.blocked === undefined ? {} : { blocked: s.blocked }) }
      return yes(onTo(s, 'breaking', e.at, { change: e.change, ...sides, ...waiting, ...(e.agent === undefined ? {} : { builder: e.agent }), ...(keep ? { agent: s.agent } : {}) }))
    }
    case 'updated':
      if (s.stage !== 'deciding') return no('It is still being worked on')
      if (sameReviewIdentity(s.change, e.change)) return no('It is the same change that was checked')
      // Only you answer what waits for you. The branch moving on is no answer, and a rule could accept it afterwards.
      if (waits) return no('It is blocked, so it waits for you')
      return yes(e.conflicts.length === 0 ? onTo(s, 'breaking', e.at, { change: e.change }) : onTo(s, 'fixing', e.at, { change: e.change, findings: [...e.conflicts], settle: true }))
    case 'blocked':
      return e.why === '' ? no('Say what is in the way') : yes(onTo(s, s.stage, s.since, { blocked: e.why, stuck: s.stuck }))
    case 'sent-back':
      if (s.stage !== 'deciding') return no('It is not waiting for your decision')
      return e.words === '' ? no('Say what is wrong, so the builder knows what to fix') : yes(back(s, e.at, [e.words], 0))
    case 'accepted': {
      const over = (): RoomResult<HandoverState> => yes(onTo(s, 'accepted', e.at, { accepted: { by: e.by, merged: { ...e.merged }, skipped: s.stage === 'dropped' && s.change === undefined ? LEFT.building : LEFT[s.stage] } }))
      if (e.by === 'outside') return over()
      if (s.change === undefined) return no('Nothing has been built yet')
      if (!sameReviewIdentity(s.change, e.change)) return no('It changed after it was checked')
      if (e.by === 'you') return over()
      if (s.stage !== 'deciding') return no('Only work that was broken, fixed and read can be accepted by a rule')
      if (waits) return no('It is blocked, so it waits for you')
      if (e.rule === 'ask') return no('This room asks you')
      if (e.rule !== 'go' && (e.risk === 'high' || e.risk === 'unknown')) return no(e.risk === 'high' ? 'It is risky, so it is yours to decide' : 'What it did was not recorded, so it is yours to decide')
      return over()
    }
    case 'dropped':
      if (e.by === 'lead' && (waits || s.stage === 'deciding')) return no('It waits for you, so only you can drop it')
      return e.why === '' ? no('Say why it was dropped') : yes(onTo(s, 'dropped', e.at))
    default: {
      if (s.stage !== AT[e.kind]) return no(`It is at another step: ${s.stage}`)
      if (s.agent !== e.agent) return no(s.agent === undefined ? 'Nobody has been given this yet' : 'Another agent has this')
      if (e.kind === 'built' || e.kind === 'fixed') {
        if (e.change.content === NO_CHANGE) return no('Nothing was changed')
        if (s.settle !== true && sameReviewIdentity(s.change, e.change)) return no('It is the same change that was found broken')
        return yes(onTo(s, 'breaking', e.at, { change: e.change, builder: e.agent, findings: [] }))
      }
      if (!sameReviewIdentity(s.change, e.change)) return no('That is about a different change from the one handed over')
      if (e.kind === 'found') {
        if (e.findings.length === 0) return no('Say how it breaks')
        if (e.check !== undefined && (e.check.exitCode === 0 || !(isAbout(e.check, s.change) || isAbout(e.check, e.on)))) return no('That check does not show it breaking')
        return yes({ ...back(s, e.at, [...e.findings]), change: e.on ?? e.change })
      }
      if (e.change.content === NO_CHANGE) return no('There is nothing in it to check')
      if (e.kind === 'held') {
        const why = heldProblem(s, e.checks, e.required, e.at, notTheirs)
        return why === null ? yes(onTo(s, 'reading', e.at)) : no(why)
      }
      if (e.said === '') return no('Say what you think after reading it')
      return yes(e.clean ? onTo(s, 'deciding', e.at) : back(s, e.at, [e.said]))
    }
  }
}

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
  if (last.kind === 'changed' || last.kind === 'updated') return 'The work did change, so that cannot be taken back'
  // The lead takes back its own moves. Taking back what a breaker found would be hiding it.
  if (by === 'lead' && !((last.kind === 'assigned' || last.kind === 'dropped') && last.by === 'lead')) return 'Only you can take that back'
  return null
}

/** Every panel this work was done from, and the one agent it belongs to. */
type Panels = Map<string, AgentId>

/** A record as it is walked: the state after each event that still stands, those events, and whose each panel is. */
interface Fold { states: HandoverState[]; live: Live[]; panels: Panels }

const top = (f: Fold): HandoverState => f.states[f.states.length - 1] as HandoverState

/** The next event, on a fold the caller drops when it is refused. */
function push(f: Fold, e: HandoverEvent): string | null {
  const now = top(f)
  if (e.kind === 'undone') {
    if (f.live.length === 0) return 'Nothing has happened to take back'
    f.live.pop()
    f.states.pop()
    const { agent: _a, ...was } = top(f)
    // Back to the step, but to nobody's hands, and every side taken since is still taken.
    f.states[f.states.length - 1] = { ...was, builders: now.builders, breakers: now.breakers, readers: now.readers }
    return null
  }
  let alias: AgentId | undefined, newPanel = false
  if ('agent' in e && e.agent !== undefined) {
    for (const panel of [e.agent.startsWith('p:') ? e.agent.slice(2) : undefined, 'panelId' in e ? e.panelId : undefined]) {
      if (panel === undefined) continue
      const owner: AgentId = f.panels.get(panel) ?? e.agent
      // An edit has happened, whatever name it was made under: both names made it.
      if (owner !== e.agent && e.kind === 'changed') alias = owner
      else if (owner !== e.agent) return 'That conversation already worked on this under another name'
      newPanel ||= !f.panels.has(panel)
      f.panels.set(panel, owner)
    }
  }
  const next = step(now, e, (panel) => f.panels.has(panel) && f.panels.get(panel) !== now.agent, alias, newPanel)
  if (!next.ok) return next.reason
  f.states.push(next.value)
  f.live.push(e)
  return null
}

function fold(events: readonly HandoverEvent[]): Fold | null {
  const f: Fold = { states: [START], live: [], panels: new Map() }
  return events.every((e) => push(f, e) === null) ? f : null
}

const FULL = 'This has gone back and forth too long. Drop it, or accept it yourself'

/** Where the work stands. The events were accepted one by one, so they fold; a list that does not is read as not started. */
export function handoverState(h: Pick<RoomHandover, 'events'> | undefined): HandoverState {
  const f = fold(h?.events ?? [])
  if (f === null) return START
  const s = top(f)
  if (h === undefined || h.events.length < HANDOVER_EVENTS_MAX || s.blocked !== undefined || !handoverOpen(s)) return s
  // Nobody can report on it or be given it again, so it waits for you, says so, and is in nobody's hands.
  return { ...onTo(s, s.stage, s.since), stuck: s.stuck, blocked: FULL }
}

/** Somebody was given it, or you did it. An agent seen editing a task nobody started has not started it. */
export function handoverBegun(h: Pick<RoomHandover, 'events'> | undefined): boolean {
  return handoverState(h).stage !== 'building' || standingEvents(h?.events ?? []).some((e) => e.kind === 'assigned')
}

/** Said however long the record is: facts about the world, and the ways out. */
const ALWAYS: readonly HandoverEvent['kind'][] = ['accepted', 'dropped', 'undone', 'changed', 'updated', 'blocked']

function admit(f: Fold, count: number, raw: HandoverEvent): RoomResult<HandoverEvent> {
  // Kept at the time it was said, even when the clock was set back: the order of the record is the order things
  // happened, and a check run since then is dated by the same clock.
  const e = parseHandoverEvent(raw)
  if (e === null) return no('That report is missing something')
  if (count >= HANDOVER_EVENTS_MAX && !ALWAYS.includes(e.kind)) return no(FULL)
  if (count >= HANDOVER_EVENTS_MAX && e.kind === 'dropped' && e.by === 'lead') return no('It waits for you, so only you can drop it')
  const why = (e.kind === 'undone' ? undoProblem(f.live, e.by) : null) ?? push(f, e)
  return why === null ? yes(e) : no(why)
}

/** The only way an event joins a handover. */
export function applyEvent(h: RoomHandover, raw: HandoverEvent): RoomResult<RoomHandover> {
  const f = fold(h.events)
  if (f === null) return no('Its record cannot be read')
  const e = admit(f, h.events.length, raw)
  return e.ok ? yes({ itemId: h.itemId, events: [...h.events, e.value] }) : e
}

/** A stored list, event by event through the same door; the reason when one could not have happened. */
export function replay(itemId: string, stored: readonly HandoverEvent[]): RoomResult<RoomHandover> {
  const f = fold([]) as Fold
  const events: HandoverEvent[] = []
  for (const raw of stored) {
    const e = admit(f, events.length, raw)
    if (!e.ok) return e
    events.push(e.value)
  }
  return yes({ itemId, events })
}

/** Who in this list could be given it now: whoever built it first when it came back, then those who have not seen it. */
export function whoCouldTake(s: HandoverState, agents: readonly AgentId[]): AgentId[] {
  const seen = new Set([...s.builders, ...s.breakers, ...s.readers])
  const rank = (a: AgentId): number => (s.stage === 'fixing' && a === s.builder ? 0 : seen.has(a) ? 2 : 1)
  return agents.filter((a) => isAgentId(a) && independenceProblem(s, a) === null).sort((a, b) => rank(a) - rank(b))
}
