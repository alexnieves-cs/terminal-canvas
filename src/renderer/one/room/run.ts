import { agentIdOf, brokenRule, cameUpBefore, codeIn, noteTold, rulesFor, rulesSaid, answerRequest, busyWith, handoverBegun, handoverCheckOf, handoverOpen, handoverState, NO_CHANGE, recordHandover, seatPanel, standingEvents, waitingFor, whoCouldTake, workingHere, type AgentId, type HandoverCheck, type HandoverEvent, type HandoverState, type Room, type RoomFacts, type RoomHandover, type RuleInForce, type RuleSaid } from '@shared/rooms'
import type { RoomsClient } from '@renderer/rooms/rooms-client'
import { sameReviewIdentity, type ReviewIdentity } from '@shared/review-identity'
import type { CheckRecord } from '@shared/check-evidence'
import type { LaneClashes, LaneUpdateResult } from '@shared/lane-merge'
import { takesWork } from '@shared/lead'
import { watcherArgv } from '@shared/task-flow'
import type { PersistedWorkItem } from '@shared/work-items'
import type { ChatState } from '@renderer/chat/chat-store'
import { couldHaveWritten, goingOf, inside, refusals, toldSo, type Going } from './talk'
import { askRules, askTidy, askVerdict, breakOrder, buildOrder, endOf, fixOrder, goOn, PLAN_OPEN, settleOrder, NO_RULES, NO_VERDICT, NOT_TIDY, readOrder, refOf, type Refused, saying, stoodAt, type Verdict, verdictIn, suggestedIn, theNotes, theRules, type Task } from './words'

/**
 * M1110. THE RUNNER: it moves each piece of work in a room to its next agent.
 *
 * It decides nothing about what a step means: `@shared/rooms` does, and refuses
 * what has no evidence. This looks at the record and at the world, and does the
 * one thing that comes next. It works from what is on disk (the record, the
 * agents' conversations, git), so closing the app in the middle loses nothing
 * and repeats nothing: each look starts again from the facts.
 *
 * Three rules keep it so.
 *
 * - **Write it down, then do it.** An agent is recorded as having the work before
 *   it is started. Found again after a crash, an agent that has the work and was
 *   never told is told.
 * - **One hand on a piece at a time** (`busy`). A look that comes while an earlier
 *   one is still working on the same piece does nothing.
 * - **What it cannot do, it says.** Everything that stops a piece ends in
 *   `blocked` with a sentence, and `blocked` waits for the person.
 *
 * `Hands` is everything it touches, so `verify:one-room-runner` runs it over a
 * real repository with agents that are scripts.
 */

export interface Lane { path: string; root: string; /** The commit it began from. */ base: string }
export interface RunnerItem extends Task, Pick<PersistedWorkItem, 'panelId' | 'plan' | 'merged' | 'backend'> {}
export interface AgentChat { panelId: string; teammateId?: string; cwd: string }
export type Got = { ok: true; panelId: string } | { ok: false; reason: string }
/** `isNew`: git has never had it. */
export interface Loose { path: string; isNew: boolean }
export interface CheckRun extends CheckRecord { /** The end of what it printed. */ tail?: string }

/**
 * M1241. Whether an agent can take this now. `rank`: whom to prefer, lower first. `wait`: it can later, so another
 * who is free is asked first. `no`: not this, whatever happens; the sentence is said when nobody is left.
 */
export type Ready = { kind: 'now'; rank?: number } | { kind: 'wait'; until: number; why: string } | { kind: 'no'; why: string }

/** What became of the plan an agent's turn ran out of. `asking`: nobody can say yet. `open`: it was used up, and takes work again. */
export type PlanWas = 'full' | 'asking' | 'open'

export interface Hands {
  now(): number
  rooms: Pick<RoomsClient, 'get' | 'change'>
  item(itemId: string): RunnerItem | undefined
  /** A teammate's name, or undefined when it is gone. */
  mate(teammateId: string): string | undefined
  facts(room: Room): RoomFacts
  /** Ends the turn an agent is in. False when it would not end. */
  still(panelId: string): Promise<boolean>
  /** The work's own folder, or null when it has none. */
  lane(itemId: string, /** Where it begins is asked again: another branch may have been brought in. */ again?: true): Promise<Lane | null>
  chats(): readonly AgentChat[]
  chat(panelId: string): ChatState
  /** A person has taken this agent over: a turn that ends now is not the agent's answer. */
  held(panelId: string): boolean
  /** The first agent on it: makes the folder and the conversation, and sends the task, with `note` after it. */
  start(itemId: string, teammateId: string, note: string): Promise<Got>
  /** Absent: everybody is, always. */
  ready?(teammateId: string, item: RunnerItem, s: HandoverState): Ready
  /** M1253. A turn failed at `since`. Null: for another reason than its plan. */
  full?(teammateId: string, item: RunnerItem, since: number): PlanWas | null
  /** A new conversation in a folder that exists. */
  join(lane: Lane, teammateId: string, item: RunnerItem): Promise<Got>
  /** Null when it went, or the sentence that says why not. */
  send(panelId: string, text: string): Promise<string | null>
  identity(folder: string, base: string): Promise<ReviewIdentity | null>
  /** Commits everything in the folder. Null when it is all committed now, or why not. */
  commit(lane: Lane, message: string): Promise<string | null>
  /** The files that are not committed, or null when git could not say. */
  loose(lane: Lane): Promise<Loose[] | null>
  /** What merges have left unsettled there. Null when git could not say. */
  clashes(lane: Lane): Promise<LaneClashes | null>
  /** The commit the lane is at. */
  head(lane: Lane): Promise<string | null>
  /** Of the task's checks, in the lane's own folder and nowhere under it. */
  runs(itemId: string, lane: Lane): Promise<CheckRun[]>
  run(itemId: string, command: string, lane: Lane): Promise<string | null>
  /** The room's rule would take it, but the branch it goes into has moved on. */
  behind(itemId: string): boolean
  /** Brings that branch into the lane. */
  update(lane: Lane): Promise<LaneUpdateResult>
  /** Allow it, on the word of the room's rule. */
  /** False: the rule no longer says yes, and it is looked at again. */
  allow(panelId: string, requestId: string, itemId: string): Promise<boolean>
}

/** An agent that has written nothing for this long is not working any more. */
export const QUIET_MS = 30 * 60_000
/** A check that has run for this long is not going to end. */
export const CHECK_MS = 30 * 60_000
/** The app stamps what a run tested a moment after it ends. */
const STAMP_MS = 20_000
/** How long a message may take to show in the conversation it was sent to. */
const SHOWN_MS = 60_000
/** How long nobody being able to take a piece is left to the lead, which may be hiring. */
export const HIRE_MS = 60_000
/** Restored conversations take a moment to come back after a launch. */
const SETTLE_MS = 15_000
/** How often finished work is measured again while it waits for a decision. */
const LOOK_MS = 30_000
const FAILS_MAX = 5
const RUNS_MAX = 3
const again = 'Try again, or give it to somebody else'
const uncommitted = (no: string): string => `What is in the folder could not be committed: ${no}. Try again`
const NO_GIT = 'Git could not read the folder of this work. See that it is still there, then try again'
/** The end of what a failed check printed, for whoever fixes it. */
const TAIL_MAX = 1200

/** Whether a breaker could have written this file as its failing test. */
export const isTestFile = (path: string): boolean => /(^|[/\\._-])(tests?|specs?|__tests__|__snapshots__|fixtures?)([/\\._-]|$)/i.test(path) || /(Test|Spec)s?\.\w+$/.test(path)

const handoverOf = (room: Room, itemId: string): RoomHandover | undefined => room.handovers.find((h) => h.itemId === itemId)
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e))

export interface Runner {
  /** Look at everything once. Resolves when all it began has settled. */
  look(): Promise<void>
  /** Nothing new is begun from here on. Resolves when what was under way has ended. */
  stop(): Promise<void>
}

export function createRunner(hands: Hands): Runner {
  const began = hands.now()
  let stopped = false
  const busy = new Set<string>()
  const fails = new Map<string, number>()
  const looks = new Set<Promise<unknown>>()
  /** By reference: when an agent was last seen waiting for an answer. */
  const heard = new Map<string, number>()
  /** By reference: when this window told an agent, and whether the folder was seen untouched after its turn. */
  const sent = new Map<string, number>(), clean = new Set<string>()
  /** Since when nobody could take it, when finished work was last measured, and the requests already answered. */
  const alone = new Map<string, number>(), measured = new Map<string, number>(), answered = new Set<string>()
  /** How often this window ran a check for one go. */
  const ran = new Map<string, number>()

  const roomNow = (roomId: string): Room | undefined => hands.rooms.get()?.find((r) => r.id === roomId)
  const settling = (): boolean => hands.now() - began < SETTLE_MS

  /** Null when it was kept, or why not. Judged again on what is stored, so a person who got there first wins. */
  async function record(roomId: string, itemId: string, event: HandoverEvent): Promise<string | null> {
    if (stopped) return 'This window has moved on'
    const r = await hands.rooms.change((rooms) => {
      const room = rooms.find((x) => x.id === roomId)
      if (room === undefined) return { ok: false, reason: 'That room is not here' }
      const next = recordHandover(room, itemId, event, waitingFor(room, hands.facts(room)))
      return next.ok ? { ok: true, value: rooms.map((x) => (x === room ? next.value : x)) } : next
    })
    return r.ok ? null : r.reason
  }
  const block = (roomId: string, itemId: string, words: string): Promise<string | null> => record(roomId, itemId, { kind: 'blocked', at: hands.now(), why: words })

  /** Said as evidence: if the room will not have it, that must not pass in silence. */
  async function report(roomId: string, itemId: string, event: HandoverEvent): Promise<void> {
    const no = await record(roomId, itemId, event)
    if (no === null || stopped) return
    const room = roomNow(roomId)
    const s = room === undefined ? undefined : handoverState(handoverOf(room, itemId))
    // Somebody moved it on in the meantime: then this was about a step that is over.
    if (s === undefined || !handoverOpen(s) || s.blocked !== undefined || ('agent' in event && event.agent !== s.agent)) return
    await block(roomId, itemId, no)
  }

  /* ── Who gets it next ──────────────────────────────────────────────────── */

  /**
   * Whoever already took this side has it again, so a room of three can go
   * round as often as it needs to: a second breaker would leave nobody to read.
   */
  function pick(room: Room, item: RunnerItem, s: HandoverState): AgentId | 'wait' | 'nobody' | { no: string } {
    const team = workingHere(room).filter((a) => takesWork(a, (id) => hands.mate(id) !== undefined))
    const side = (s.stage === 'fixing' ? (s.builder === undefined ? s.builders : [s.builder]) : s.stage === 'breaking' ? s.breakers : s.stage === 'reading' ? s.readers : []).filter((a) => team.includes(a))
    const could = side.length > 0 ? whoCouldTake(s, side) : whoCouldTake(s, team)
    if (could.length === 0) return 'nobody'
    const ready = new Map<AgentId, Ready>()
    const at = (a: AgentId): Ready => { const r = ready.get(a) ?? hands.ready?.(a.slice(2), item, s) ?? { kind: 'now' }; ready.set(a, r); return r }
    // Whoever has to wait on a side is waited for: another one in its place is one fewer who has not seen the work.
    // One that may not take it at all leaves it to anybody else who may.
    const pool = [could, whoCouldTake(s, team)].find((p) => p.some((a) => at(a).kind !== 'no'))
    if (pool === undefined) { const no = at(could[0] as AgentId); return no.kind === 'no' ? { no: no.why } : 'wait' }
    const all = hands.rooms.get() ?? []
    const load = (a: AgentId): number => room.handovers.filter((h) => { const x = handoverState(h); return x.builders.includes(a) || x.breakers.includes(a) || x.readers.includes(a) }).length
    const rank = (a: AgentId): number => { const r = at(a); return r.kind === 'now' ? r.rank ?? 0 : 0 }
    const free = pool.filter((a) => at(a).kind === 'now' && all.every((r) => busyWith(r, a) === undefined))
    return [...free].sort((a, b) => rank(a) - rank(b) || load(a) - load(b))[0] ?? 'wait'
  }

  async function give(room: Room, item: RunnerItem, s: HandoverState): Promise<void> {
    if (s.stage === 'breaking' && (item.checks ?? []).length === 0) { await block(room.id, item.id, 'The task names no check, so nothing can show that it holds. Add one to the task, then try again'); return }
    // The room will not start it, and rightly: what it builds on is not coming. Nobody would ever hear that.
    const gone = s.stage !== 'building' || handoverBegun(handoverOf(room, item.id)) ? undefined : room.plan.find((w) => w.itemId === item.id)?.after?.find((x) => room.plan.some((w) => w.itemId === x) && handoverState(handoverOf(room, x)).stage === 'dropped')
    if (gone !== undefined) { await block(room.id, item.id, `This comes after “${hands.item(gone)?.title ?? 'another task'}”, which was dropped. Start it anyway, or take one of them out of the plan`); return }
    const who = pick(room, item, s)
    if (who === 'wait') return
    if (typeof who === 'object') { await block(room.id, item.id, `Nobody here can take this: ${who.no.replace(/[.\s]+$/, '')}. Then try again`); return }
    if (who === 'nobody') {
      const since = alone.get(item.id) ?? hands.now()
      alone.set(item.id, since)
      // Work nobody has begun is the lead's to staff. What is under way would otherwise stand still and say nothing.
      if (handoverBegun(handoverOf(room, item.id)) && hands.now() - since >= HIRE_MS) await block(room.id, item.id, s.stage === 'building' || s.stage === 'fixing' ? 'Nobody in this room can build this. Hire an agent, then try again' : `Everybody here has already had a hand in this, so nobody can ${s.stage === 'breaking' ? 'try to break' : 'read'} it fairly. Hire another agent, then try again`)
      return
    }
    alone.delete(item.id)
    if (s.stage !== 'building' && await moved(room, item, s)) return
    // Refused here is not a failure: the room is paused, or it comes after something, or somebody else got there first.
    await record(room.id, item.id, { kind: 'assigned', at: hands.now(), agent: who, by: 'lead' })
  }

  /** Never in the middle of a merge: a commit ends it as it stands, with whatever nobody has settled yet. */
  async function commit(lane: Lane, message: string): Promise<string | null> {
    const left = await hands.clashes(lane)
    if (left === null) return 'git could not read the folder'
    return left.open ? 'a merge there is not finished. Finish it or call it off' : hands.commit(lane, message)
  }

  /**
   * The folder is not what was last recorded. Who did it: the one agent on this
   * work that has used anything since that could change a file, or nobody the app saw, which is the
   * person. More than one, and it may have been any of them.
   */
  async function moved(room: Room, item: RunnerItem, s: HandoverState): Promise<boolean> {
    const lane = await hands.lane(item.id)
    if (lane === null || s.change === undefined) return false
    const now = await hands.identity(lane.path, s.change.base)
    if (now === null || sameReviewIdentity(now, s.change)) return false
    // The other branch is in it and the record does not say so: the app closed between the two. Counted from where it
    // was, everything that landed there would be this work's, and somebody would be said to have written it.
    // Or it was merged there by hand, with marks left in it.
    if (s.stage === 'deciding') {
      const at = (await hands.lane(item.id, true))?.base ?? s.change.base, left = await hands.clashes(lane)
      const change = at === s.change.base ? now : await hands.identity(lane.path, at)
      if (left === null) { await block(room.id, item.id, NO_GIT); return true }
      if (change !== null && !left.open && (at !== s.change.base || left.marked.length > 0)) { await broughtIn(room, item, { kind: 'updated', into: 'The branch it goes into', base: at, /* What clashed went with the record that was never made. The marks are still there. */ conflicts: left.marked }, change); return true }
    }
    const wrote = new Map<AgentId, string>(), events = standingEvents(handoverOf(room, item.id)?.events ?? []), since = seenAt(events, s)
    for (const e of events) {
      if (!('agent' in e) || e.agent === undefined || e.panelId === undefined) continue
      if (hands.chat(e.panelId).turns.some((t) => t.role === 'assistant' && t.at > since) && couldHaveWritten(hands.chat(e.panelId).turns, since)) wrote.set(e.agent, e.panelId)
    }
    // It is on its way back with something to fix. An edit of the person's does not answer that: whoever gets it sees both.
    if (s.stage === 'fixing' && wrote.size === 0) return false
    const only = wrote.size === 1 ? [...wrote][0] : undefined
    // Committed first and measured after: for git a new file is another change once it is committed.
    const no = await commit(lane, `As it was handed on: ${item.title}`)
    if (no !== null) { await block(room.id, item.id, uncommitted(no)); return true }
    const kept = await hands.identity(lane.path, s.change.base)
    if (kept === null || sameReviewIdentity(kept, s.change)) return false
    // Refused when it is nothing new, such as a builder already at it again: then there is no reason to wait.
    return (await record(room.id, item.id, { kind: 'changed', at: hands.now(), change: kept, ...(wrote.size === 0 ? { by: 'you' as const } : only === undefined ? {} : { agent: only[0], panelId: only[1] }) })) === null
  }

  /**
   * What was checked is no longer what would land. The app brings the other
   * branch in, and the work goes round once more: from the checks when nothing
   * clashed, from its builder when something did.
   */
  async function bringUp(room: Room, item: RunnerItem): Promise<void> {
    const lane = await hands.lane(item.id)
    if (lane === null || stopped) return
    const r = await hands.update(lane)
    if (r.kind === 'current') return
    if (r.kind === 'refused') { measured.delete(item.id); await block(room.id, item.id, `It is behind the branch it goes into, and could not be brought up to date: ${r.reason}. When that is sorted out, try again`); return }
    const change = await hands.identity(lane.path, r.base)
    if (change === null) { await block(room.id, item.id, NO_GIT); return }
    await broughtIn(room, item, r, change)
  }

  async function broughtIn(room: Room, item: RunnerItem, r: Extract<LaneUpdateResult, { kind: 'updated' }>, change: ReviewIdentity): Promise<void> {
    if (change.content === NO_CHANGE) { await block(room.id, item.id, `${r.into} already does all of this, so nothing is left to accept. Drop it, or send it back with what is missing`); return }
    await report(room.id, item.id, { kind: 'updated', at: hands.now(), change, from: r.into, conflicts: r.conflicts.slice(0, 200) })
  }

  /* ── The agent that has it ─────────────────────────────────────────────── */

  async function follow(room: Room, item: RunnerItem, s: HandoverState, agent: AgentId): Promise<void> {
    const events = handoverOf(room, item.id)?.events ?? []
    const at = events.map((e) => e.kind).lastIndexOf('assigned')
    const ref = refOf(item.id, at)
    const lane = await hands.lane(item.id)
    const mate = agent.startsWith('t:') ? agent.slice(2) : undefined
    const name = (mate === undefined ? undefined : hands.mate(mate)) ?? 'The agent'
    const stop = (words: string): Promise<string | null> => block(room.id, item.id, words)
    /** Still this go, and nobody stopped the room: starting an agent takes long enough for you to change your mind. */
    const wanted = (): boolean => {
      const now = roomNow(room.id), h = now === undefined ? undefined : handoverOf(now, item.id)
      return now !== undefined && now.stopped === undefined && h !== undefined && handoverOpen(handoverState(h)) && h.events.map((e) => e.kind).lastIndexOf('assigned') === at
    }

    /** It began and is not wanted any more. One that will not stop still writes in the folder, so nobody else may have it. */
    const end = async (panelId: string): Promise<void> => { if (!await hands.still(panelId)) await stop(`${name} would not stop. Close its conversation, then try again`) }

    const given = events[at]
    const seated = room.team.find((x) => x.agentId === agent)?.panelId
    /** It was given a seat during this go, and what sat there is gone. Opening it again would undo what the person did. */
    const closed = seated !== undefined && given?.kind === 'assigned' && given.panelId !== seated && !hands.chats().some((c) => c.panelId === seated)
    // The first start prepares the folder as well, and says no when that fails. A folder whose conversation never
    // opened may be one of those, so it is started again and not merely joined: the canvas's verb goes on from there.
    if (lane === null || (s.stage === 'building' && s.change === undefined && !hands.chats().some((c) => c.panelId === item.panelId))) {
      if (settling() && item.panelId !== undefined) return
      if (s.stage !== 'building' || s.change !== undefined) { await stop('The folder this was built in is gone. Drop it, and add it as a new task to build it again'); return }
      if (lane !== null && closed) { await stop(`${name}'s conversation was closed before the work was done. ${again}`); return }
      if (mate === undefined) { await stop('That conversation works in a folder of its own, so it cannot start this. Give this to a hired agent'); return }
      if (stopped) return
      sent.set(ref, hands.now())
      const rules = inForce(room)
      const r = await hands.start(item.id, mate, `${theRules(rules)}${theNotes(room.memory)}`.trim()).catch((e: unknown) => { sent.delete(ref); throw e })
      if (!r.ok) { sent.delete(ref); await stop(`${name} could not start: ${r.reason}`); return }
      await seat(agent, r.panelId)
      await toldOf(room, item, agent, rules)
      if (!wanted()) await end(r.panelId)
      return
    }

    const here = hands.chats().filter((c) => inside(lane.path, c.cwd) && agentIdOf(mate === undefined ? { panelId: c.panelId } : c) === agent)
    let panelId = (here.find((c) => c.panelId === seated) ?? here[0])?.panelId
    if (panelId === undefined) {
      if (settling()) return
      if (mate === undefined) { await stop('That conversation works in another folder. Give this to a hired agent'); return }
      if (closed) { await stop(`${name}'s conversation was closed before the work was done. ${again}`); return }
      if (stopped) return
      const r = await hands.join(lane, mate, item)
      if (!r.ok) { await stop(`${name} could not start: ${r.reason}`); return }
      panelId = r.panelId
    }
    if (panelId !== seated) { const no = await seat(agent, panelId); if (no !== null) { await stop(`${name} could not take a seat in this room: ${no}`); return } }
    if (hands.held(panelId)) return

    const chat = hands.chat(panelId)
    if (chat.refusal !== null) { await stop(`${name} could not start: ${chat.refusal}`); return }
    if (chat.snapshot === null) return
    // The one message without a reference is the one `start` sends, which opens the conversation. Older than this go, it was about another.
    const first = s.stage === 'building' && panelId === item.panelId && (chat.turns.find((t) => t.role === 'user')?.at ?? 0) >= (events[at]?.at ?? 0)
    const going = goingOf(chat, ref, first, sent.get(ref))
    const say = async (text: string, rules: readonly RuleInForce[] = []): Promise<void> => {
      if (stopped || !wanted()) return
      sent.set(ref, hands.now())
      const no = await hands.send(panelId, text)
      if (no !== null) { sent.delete(ref); await stop(`${name} could not be told what to do: ${no}`) }
      else {
        await toldOf(room, item, agent, rules)
        if (!wanted()) await end(panelId)
      }
    }
    switch (going.kind) {
      case 'untold':
        // It was sent a moment ago, and the conversation has not shown it yet.
        if (hands.now() - (sent.get(ref) ?? -Infinity) < SHOWN_MS) return
        if (s.stage === 'breaking' || s.stage === 'reading') {
          if (await moved(room, item, s)) return
          clean.delete(ref)
        }
        if (!await handedOn(item, lane, stop)) return
        { const rules = inForce(room); await say(orderFor(room, item, s, events, lane, await hands.head(lane), ref, rules), rules) }
        return
      case 'at-it':
        // Answered after an hour, it has had no time yet to write anything.
        if (going.waits) heard.set(ref, hands.now())
        else if (hands.now() - Math.max(going.quietSince, heard.get(ref) ?? 0) >= QUIET_MS) await stop(`${name} has written nothing for half an hour. Look at the screen. ${again}`)
        return
      case 'cut-off': { const rules = inForce(room); await say(goOn(ref, rules, s.stage === 'breaking' || s.stage === 'reading'), rules); return }
      case 'stopped': await stop(going.held === undefined ? `${name} was stopped before the work was done. ${again}` : `${name} ${going.held}, and the work is not done. Raise that first. ${again}`); return
      case 'failed': {
        // Once in a go: one that meets the end of its plan again has more to do than a plan holds, and that is yours to see.
        const since = chat.lastTurn?.at
        const plan = mate === undefined || since === undefined || toldSo(chat.turns, ref, PLAN_OPEN) ? null : hands.full?.(mate, item, since) ?? null
        if (plan === 'full' || plan === 'asking') return
        if (plan === 'open') { const rules = inForce(room); await say(goOn(ref, rules, s.stage === 'breaking' || s.stage === 'reading', PLAN_OPEN), rules); return }
        await stop(`${name} stopped with an error${going.why === '' ? '' : `: ${going.why.replace(/[.\s]+$/, '')}`}. ${again}`)
        return
      }
      case 'ended': await ended({ room, item, s, agent, name, panelId, lane, ref, going, say, stop })
    }
  }

  /**
   * What is in the folder is committed before anybody is given it, so what the next one leaves can be told
   * from what was there: your own edit would otherwise look like theirs.
   */
  async function handedOn(item: RunnerItem, lane: Lane, stop: (words: string) => Promise<string | null>): Promise<boolean> {
    if (stopped) return false
    const no = await commit(lane, `As it was handed on: ${item.title}`)
    if (no !== null) await stop(uncommitted(no))
    return no === null
  }

  /** What the person said no to in this folder, whoever asked: the conversations keep it, so a restart forgets none. */
  function refusedIn(lane: Lane): Refused[] {
    // All of them as one, because a yes to the fixer answers what the builder was refused.
    return refusals(hands.chats().filter((c) => inside(lane.path, c.cwd)).flatMap((c) => hands.chat(c.panelId).turns.map((t) => ({ ...t, blocks: t.blocks.map((b) => (b.type === 'tool_use' ? { ...b, id: `${c.panelId}/${b.id}` } : b.type === 'tool_result' ? { ...b, toolUseId: `${c.panelId}/${b.toolUseId}` } : b)) }))).sort((a, b) => a.at - b.at))
  }

  /** Its own rules and those other rooms lend to all, as they stand now and not when this look began. */
  const inForce = (room: Room): RuleInForce[] => rulesFor(hands.rooms.get() ?? [room], room.id)

  /** So a rule can say whom it was given to. Nothing waits for it, and the work goes on if it cannot be kept. */
  async function toldOf(room: Room, item: RunnerItem, agent: AgentId, rules: readonly RuleInForce[]): Promise<void> {
    if (stopped || rules.length === 0) return
    await hands.rooms.change((rooms) => ({ ok: true, value: rooms.map((x) => (x.id === room.id ? noteTold(x, { agent, itemId: item.id, at: hands.now(), rules }) : x)) }))
  }

  function orderFor(room: Room, work: RunnerItem, s: HandoverState, events: readonly HandoverEvent[], lane: Lane, head: string | null, ref: string, rules: readonly RuleInForce[]): string {
    const base = s.change?.base ?? lane.base, refused = refusedIn(lane), { memory } = room
    // What the person said when they sent it back is part of what was asked, or whoever reads it cold sends it back again for having it.
    const asked = standingEvents(room.handovers.find((h) => h.itemId === work.id)?.events ?? []).flatMap((e) => (e.kind === 'sent-back' ? [e.words] : [])), item = asked.length === 0 ? work : { ...work, asked }
    if (s.stage === 'building') return buildOrder(item, ref, memory, refused, rules)
    if (s.stage === 'breaking') return breakOrder(item, base, head, ref, memory, refused, rules)
    if (s.stage === 'reading') return readOrder(item, base, head, ref, memory, rules)
    const sentBy = standingEvents(events).filter((e) => e.kind === 'found' || e.kind === 'read' || e.kind === 'sent-back' || e.kind === 'updated').pop()
    if (sentBy?.kind === 'updated') return settleOrder(item, sentBy.from, sentBy.conflicts, ref, memory, refused, rules)
    return fixOrder(sentBy?.kind === 'sent-back' ? { ...work, asked: asked.slice(0, -1) } : item, s, sentBy?.kind === 'sent-back', ref, memory, refused, rules, sentBy?.kind === 'sent-back' || cameUpBefore(room, item.id, s.findings))
  }

  async function seat(agent: AgentId, panelId: string): Promise<string | null> {
    if (stopped) return 'This window has moved on'
    const r = await hands.rooms.change((rooms) => seatPanel(rooms, agent, panelId))
    return r.ok ? null : r.reason
  }

  /* ── What it did, by the evidence ──────────────────────────────────────── */

  const judged = (rules: RuleSaid[]): { rules?: RuleSaid[] } => (rules.length === 0 ? {} : { rules })

  /**
   * A broken rule is a finding, in the rule's own words, whatever else the verdict was. What cannot be read for certain
   * is null, and asked again: a broken rule is never let by because it was named wrongly, and a bad verdict is never
   * made a good one. Only a rule you have removed since it was given to this agent counts for nothing.
   */
  function byTheRules(v: Verdict, room: Room, itemId: string, agent: AgentId): { good: boolean; findings: string[]; said: RuleSaid[] } | null {
    const rules = inForce(room), { said, unknown } = rulesSaid(rules, v.rules), broken = said.filter((r) => !r.kept).map(brokenRule)
    if (broken.length > 0) return { good: false, findings: v.good ? broken : [...broken, ...v.findings], said }
    if (!v.good && v.findings.length > 0) return { good: false, findings: v.findings, said }
    const removed = (code: string): boolean => (room.told ?? []).some((t) => t.agent === agent && t.itemId === itemId && t.code === codeIn(code) && !rules.some((r) => r.note.id === t.noteId))
    return (v.unsure && (rules.length > 0 || !v.good)) || unknown.some((x) => !x.kept && !removed(x.rule)) ? null : { good: true, findings: v.good ? v.findings : [], said }
  }

  interface Go { room: Room; item: RunnerItem; s: HandoverState; agent: AgentId; name: string; panelId: string; lane: Lane; ref: string; going: Extract<Going, { kind: 'ended' }>; say: (text: string, rules?: readonly RuleInForce[]) => Promise<void>; stop: (words: string) => Promise<string | null> }

  async function ended(g: Go): Promise<void> {
    const { room, item, s, agent, name, lane, going, stop } = g
    const from = { at: hands.now(), agent }
    if (s.stage === 'building' || s.stage === 'fixing') {
      const done = await commit(lane, item.title)
      if (done !== null) { await stop(`What ${name} did could not be committed: ${done}`); return }
      const idle = `${name} finished without changing anything. ${saying(going.text)}. Try again, give it to somebody else, or drop it if there is nothing to do`
      const left = await hands.clashes(lane)
      if (left === null) { await stop(NO_GIT); return }
      if (left.marked.length > 0) { await stop(`${name} left both versions in ${left.marked.slice(0, 3).join(', ')}. ${saying(going.text)}. ${again}`); return }
      // Counted from where it was first: the main folder may be on another branch now, and that is nobody's fix.
      if (s.stage === 'fixing' && s.settle !== true && s.change !== undefined && sameReviewIdentity(await hands.identity(lane.path, s.change.base) ?? undefined, s.change)) { await stop(idle); return }
      // Asked again: the other branch may have come in without a step of its own, and what landed there is not this work's.
      const change = await hands.identity(lane.path, (s.stage === 'fixing' ? (await hands.lane(item.id, true))?.base : undefined) ?? s.change?.base ?? lane.base)
      if (change === null) { await stop(NO_GIT); return }
      if (change.content === NO_CHANGE) { await stop(idle); return }
      const { text, rule } = suggestedIn(going.text), said = text === '' ? {} : { said: text }
      await report(room.id, item.id, s.stage === 'building' ? { kind: 'built', ...from, at: hands.now(), change, ...said } : { kind: 'fixed', ...from, at: hands.now(), change, ...said, ...(rule === undefined ? {} : { rule }) })
      return
    }
    if (s.stage !== 'breaking' && s.stage !== 'reading') return
    const stage = s.stage, was = s.change as ReviewIdentity
    // The work moved after it answered, so that answer was about something else.
    if (going.at < s.since) { if (!await handedOn(item, lane, stop)) return; const head = await hands.head(lane), rules = inForce(room); await g.say(orderFor(room, item, s, [], lane, head, g.ref, rules), rules); return }
    const said = verdictIn(going.text, stage), held = inForce(room)
    const verdict = said === null ? null : byTheRules(said, room, item.id, agent)
    if (said !== null && verdict === null) {
      // Asked once about the rules as they are now. One that was reworded since has not been asked about.
      if (going.told.some((t) => t.startsWith(NO_RULES) && held.every((r) => t.includes(r.code)))) await stop(`${name} gave a verdict, but what it said about the rules of this room could not be read. ${saying(going.text)}. ${again}`)
      else await g.say(askRules(stage, g.ref, held), held)
      return
    }
    if (verdict === null) {
      if (going.told.some((t) => t.startsWith(NO_VERDICT))) await stop(`${name} did not say whether the work ${stage === 'breaking' ? 'holds' : 'is right'}. ${saying(going.text)}. ${again}`)
      else await g.say(askVerdict(stage, g.ref, held), held)
      return
    }
    const now = await hands.identity(lane.path, was.base)
    if (now === null) { await stop(NO_GIT); return }

    if (!sameReviewIdentity(now, was)) {
      // Seen untouched after the agent was done, and different now: a check wrote into the folder.
      if (clean.has(g.ref)) { await stop('The folder changed while the checks ran, so they do not count. If you did not edit it, the checks write files there: have git ignore those. Then try again'); return }
      // It only looked, so it was somebody else: the person, in an editor.
      if (!couldHaveWritten(hands.chat(g.panelId).turns, seenAt(standingEvents(handoverOf(room, item.id)?.events ?? []), s)) && await moved(room, item, s)) return
      const left = await leftBehind(g)
      if (!(stage === 'breaking' && !verdict.good && left.test)) {
        if (!going.told.some((t) => t.startsWith(NOT_TIDY))) { await g.say(askTidy(stage, g.ref, held), held); return }
        // It has edited the work, so from here on it is one of its builders.
        const done = await commit(lane, item.title)
        if (done !== null) { await stop(`What ${name} left in the folder could not be committed: ${done}`); return }
        const change = await hands.identity(lane.path, was.base)
        if (change === null) { await stop(NO_GIT); return }
        await report(room.id, item.id, { kind: 'changed', at: hands.now(), change, agent, panelId: g.panelId })
        return
      }
      const done = await commit(lane, `A failing test: ${item.title}`)
      if (done !== null) { await stop(`${name}'s failing test could not be committed: ${done}`); return }
      const on = await hands.identity(lane.path, was.base)
      if (on === null) { await stop(NO_GIT); return }
      await report(room.id, item.id, { kind: 'found', ...from, at: hands.now(), change: was, findings: verdict.findings.slice(0, 20), on, ...judged(verdict.said) })
      return
    }
    clean.add(g.ref)
    if (stage === 'reading') {
      await report(room.id, item.id, { kind: 'read', ...from, at: hands.now(), change: was, clean: verdict.good, said: verdict.findings.join('\n') || 'It read the change and found nothing wrong', ...judged(verdict.said) })
      return
    }
    if (!verdict.good) { await report(room.id, item.id, { kind: 'found', ...from, at: hands.now(), change: was, findings: verdict.findings.slice(0, 20), ...judged(verdict.said) }); return }
    await prove(g, was, verdict.said)
  }

  /** Whether all a breaker left is a new test of its own. Not one that was there: emptied, it would pass for ever. */
  async function leftBehind(g: Go): Promise<{ test: boolean }> {
    // What it committed cannot be told from the work, so it may commit nothing.
    const before = g.going.told.map(stoodAt).filter((h) => h !== null).pop(), after = await hands.head(g.lane)
    if (before === undefined || after !== before) return { test: false }
    const files = await hands.loose(g.lane)
    return { test: files !== null && files.length > 0 && files.every((f) => f.isNew && isTestFile(f.path)) }
  }

  /**
   * It says it could not break it. That is not proof: the checks are, each run
   * by the app, on its own, after the breaker had it, on exactly this change.
   */
  async function prove(g: Go, was: ReviewIdentity, said: RuleSaid[]): Promise<void> {
    const { room, item, s, agent, lane, stop } = g
    const required = item.checks ?? []
    if (required.length === 0) { await stop('The task names no check, so nothing can show that it holds. Add one to the task, then try again'); return }
    const runs = (await hands.runs(item.id, lane)).filter((r) => startedAt(r) >= s.since)
    const checks: HandoverCheck[] = []
    for (const command of required) {
      const r = runs.filter((x) => flat(x.command) === recorded(command)).sort((a, b) => startedAt(b) - startedAt(a))[0]
      if (r === undefined) {
        if (stopped) return
        // A run nobody can find again would be started for ever.
        const key = `${g.ref}/${s.since}/${command}`, times = (ran.get(key) ?? 0) + 1
        if (times > RUNS_MAX) { ran.delete(key); await stop(`The app ran ${command} and could not find what came of it. Try again`); return }
        ran.set(key, times)
        const no = await hands.run(item.id, command, lane)
        if (no !== null) await stop(`${command} could not be run: ${no}. Try again when that is put right`)
        return
      }
      if (r.observed === 'running') {
        if (hands.now() - startedAt(r) >= CHECK_MS) await stop(`${command} has been running for half an hour. Stop it, see what holds it up, then try again`)
        return
      }
      if (r.tested === undefined) {
        if (hands.now() - r.at >= STAMP_MS) await stop(`The app could not tell which change ${command} ran on. Try again`)
        return
      }
      const here = await hands.identity(lane.path, r.tested.base)
      const c = handoverCheckOf(r, { change: was, here: here ?? undefined })
      if (c === null) { await stop(`${command} did not leave a result that counts. ${r.exitCode === null || r.exitCode === undefined ? 'It was stopped' : 'The folder changed while it ran'}. Try again`); return }
      if (c.exitCode !== 0) {
        const printed = endOf(r.tail ?? '', TAIL_MAX)
        await report(room.id, item.id, { kind: 'found', at: hands.now(), agent, change: was, check: c, findings: [`\`${command}\` fails, with code ${c.exitCode}.${printed === '' ? '' : ` It ends with:\n${printed}`}`], ...judged(said) })
        return
      }
      checks.push(c)
    }
    await report(room.id, item.id, { kind: 'held', at: hands.now(), agent, change: was, checks, required, ...judged(said), ...(g.going.text === '' ? {} : { said: g.going.text }) })
  }

  /* ── What the room's rule answers ──────────────────────────────────────── */

  /** One that cannot be looked at must not keep the others waiting. */
  async function answer(room: Room): Promise<void> {
    if (room.reviewed === false || room.stopped !== undefined) return
    for (const h of room.handovers) {
      const s = handoverState(h)
      if (s.agent === undefined || !handoverOpen(s) || !room.plan.some((w) => w.itemId === h.itemId)) continue
      const panelId = room.team.find((x) => x.agentId === s.agent)?.panelId
      if (panelId === undefined || hands.held(panelId)) continue
      // Seated from its last piece of work until it is told about this one: what it asked for there is not about this.
      const lane = await hands.lane(h.itemId).catch(() => null), cwd = hands.chat(panelId).snapshot?.cwd
      if (stopped || lane === null || cwd === undefined || !inside(lane.path, cwd)) continue
      for (const p of hands.facts(room).requests.filter((r) => r.agentId === s.agent)) {
        const key = `${panelId}/${p.id}`
        if (answered.has(key) || answerRequest(room.rule, p).who !== 'rule') continue
        answered.add(key)
        if (!await hands.allow(panelId, p.id, h.itemId).catch(() => false)) answered.delete(key)
      }
    }
  }

  /* ── One look ──────────────────────────────────────────────────────────── */

  async function advance(roomId: string, itemId: string): Promise<void> {
    const room = roomNow(roomId), item = hands.item(itemId)
    if (room === undefined || room.reviewed === false || room.stopped !== undefined || item === undefined) return
    const s = handoverState(handoverOf(room, itemId))
    if (s.stage === 'accepted') return
    // Landed by something that is not this room. A minute, because whoever lands it for the room records that itself.
    if (item.merged !== undefined) {
      if (hands.now() - item.merged.at > 60_000) await record(roomId, itemId, { kind: 'accepted', at: hands.now(), by: 'outside', merged: { into: item.merged.into, sha: item.merged.sha, at: item.merged.at } })
      return
    }
    if (!handoverOpen(s) || s.stuck || s.blocked !== undefined) return
    if (item.plan?.run !== undefined && item.plan.run.doneAt === undefined) {
      if (handoverBegun(handoverOf(room, itemId))) await block(roomId, itemId, 'An older team plan is running this task as well. Stop that plan, then try again')
      return
    }
    if (s.stage === 'deciding') {
      if (hands.now() - (measured.get(itemId) ?? 0) < LOOK_MS) return
      measured.set(itemId, hands.now())
      if (await moved(room, item, s)) return
      if (hands.behind(itemId)) await bringUp(room, item)
      return
    }
    await (s.agent === undefined ? give(room, item, s) : follow(room, item, s, s.agent))
  }

  async function one(roomId: string, itemId: string): Promise<void> {
    if (busy.has(itemId)) return
    busy.add(itemId)
    try {
      await advance(roomId, itemId)
      fails.delete(itemId)
    } catch (e) {
      if (stopped) return
      const n = (fails.get(itemId) ?? 0) + 1
      fails.set(itemId, n)
      console.error('the room could not take its next step', e)
      if (n >= FAILS_MAX) { fails.delete(itemId); await block(roomId, itemId, `The app could not take the next step: ${why(e)}. Try again`).catch(() => undefined) }
    } finally {
      busy.delete(itemId)
    }
  }

  return {
    async look() {
      if (stopped) return
      const rooms = hands.rooms.get() ?? []
      const all = Promise.all(rooms.flatMap((r) => [answer(r).catch((e: unknown) => { console.error('the room could not answer a request', e) }), ...r.plan.map((w) => one(r.id, w.itemId))]))
      looks.add(all)
      try { await all } finally { looks.delete(all) }
    },
    async stop() { stopped = true; await Promise.allSettled([...looks]) }
  }
}

/**
 * When the folder last held exactly the recorded change. Not when the work was last given out: somebody who
 * edited it, was stopped, and got it again has edited it all the same.
 */
const seenAt = (events: readonly HandoverEvent[], s: HandoverState): number => [...events].reverse().find((e) => 'change' in e)?.at ?? s.since

const flat = (command: string): string => command.trim().split(/\s+/).join(' ')
/** The task's check as a run of it is recorded: with a mark of the shell's in it, it went through `/bin/sh -c`. */
const recorded = (command: string): string => { const a = watcherArgv(command); return flat(a === null ? command : [a.command, ...a.args].join(' ')) }
const startedAt = (r: CheckRecord): number => Number(/:(\d+)$/.exec(r.key)?.[1] ?? 0)
