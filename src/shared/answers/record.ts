import { handoverState, standingEvents, type AgentId, type HandoverCheck, type HandoverEvent, type HandoverState, type Room } from '../rooms'
import type { AnswerFacts, Card, Claim, Source, Subject, TaskNow } from './types'
import { brief, quoted, sentence, whenStopped } from './words'

/**
 * M1230. The record, piece by piece, and the cards made from it. `answer.ts`
 * picks which pieces a question is about; what a piece says is decided here,
 * once, so two answers never tell one event in two ways.
 */

type Told = Exclude<HandoverEvent, { kind: 'undone' }>
export interface Piece { room: Room; itemId: string; task: TaskNow; events: Told[]; state: HandoverState; /** Still in its room's plan. */ planned: boolean }

const GONE: TaskNow = { title: 'A task that is no longer on the board', line: 'It is no longer on the board', mark: 'idle', missing: [] }

/** An imported room nobody has looked at says whatever its file says, so it answers nothing. */
export const readRooms = (f: AnswerFacts): Room[] => f.rooms.filter((r) => r.reviewed !== false)

/** One piece for each task. `every`: one for each room it was in, for what happened rather than how it stands. */
export function piecesOf(f: AnswerFacts, about: Subject, every = false): Piece[] {
  const all = readRooms(f).flatMap((room) => {
    const planned = room.plan.map((w) => w.itemId)
    return [...new Set([...planned, ...room.handovers.map((h) => h.itemId)])].map((itemId): Piece => {
      const h = room.handovers.find((x) => x.itemId === itemId)
      return { room, itemId, task: f.task(itemId) ?? GONE, events: standingEvents(h?.events ?? []), state: handoverState(h), planned: planned.includes(itemId) }
    })
  })
  const its = all.filter((p) => (about.itemId !== undefined ? p.itemId === about.itemId : (about.roomId === undefined || p.room.id === about.roomId) && (about.agentId === undefined || touched(p, about.agentId))))
  if (every) return its
  // One task may have been in two rooms. The one that has it now speaks for it.
  return [...new Set(its.map((p) => p.itemId))].map((id) => { const same = its.filter((p) => p.itemId === id); return same.find((p) => p.planned) ?? same[same.length - 1] as Piece })
}
export const touched = (p: Piece, agent: AgentId): boolean => p.state.agent === agent || p.events.some((e) => 'agent' in e && e.agent === agent)

/* ── Sources ─────────────────────────────────────────────────────────────── */

export const proofOf = (p: Piece): Source => ({ at: 'proof', roomId: p.room.id, itemId: p.itemId })
/** What a run printed, when that was kept; else the proof, which shows the run. */
export const runSource = (p: Piece, c: { command: string; outputId?: string }): Source => (c.outputId === undefined ? proofOf(p) : { at: 'output', roomId: p.room.id, itemId: p.itemId, outputId: c.outputId, command: c.command })
/** The agent's screen, or its room when it has none open. */
export const agentSource = (f: AnswerFacts, room: Room, agent: AgentId): Source => {
  const { panelId } = f.agent(room, agent)
  return panelId === undefined ? { at: 'room', roomId: room.id } : { at: 'screen', roomId: room.id, panelId }
}
/** Where a sentence about nothing in particular can be checked. */
export const wide = (about: Subject): Source => (about.roomId === undefined ? { at: 'floor' } : { at: 'room', roomId: about.roomId })
/** `none` answers when there is nothing to point at. */
export const sources = (xs: readonly Source[], none: Source): readonly [Source, ...Source[]] => {
  const [first = none, ...rest] = xs
  return [first, ...rest]
}
export const claim = (text: string, from: Source, when?: number): Claim => ({ text: sentence(text), from: [from], ...(when === undefined ? {} : { when }) })

/* ── What happened ───────────────────────────────────────────────────────── */

const ran = (c: Pick<HandoverCheck, 'command' | 'exitCode'>): string => `${c.command} ${c.exitCode === 0 ? 'passed' : `failed with exit code ${c.exitCode}`}`

/** One event, told once. An agent's words are said to be its words: they are what it said, not what is so. */
export function told(f: AnswerFacts, p: Piece, e: Told): Claim {
  const who = 'agent' in e && e.agent !== undefined ? f.agent(p.room, e.agent).name : 'Somebody'
  const c = (text: string, from: Source = proofOf(p)): Claim => claim(text, from, timeOf(e))
  switch (e.kind) {
    case 'assigned': return c(`${who} was given it${e.by === 'you' ? ' by you' : ''}`)
    case 'built': return c(`${who} built it`)
    case 'fixed': return c(`${who} changed it to answer what was found`)
    case 'found': return c(`${who} broke it, and said: ${brief(e.findings.join(' '))}`, e.check === undefined ? undefined : runSource(p, e.check))
    case 'held': return c(`${who} tried to break it and could not. ${e.checks.map(ran).join(', ')}`, e.checks.length === 1 ? runSource(p, e.checks[0] as HandoverCheck) : undefined)
    case 'read': return c(e.clean ? `${who} read it cold and found nothing wrong` : `${who} read it and said: ${brief(e.said)}`)
    case 'changed': return c(e.by === 'you' ? 'You changed it' : `${who} changed it`)
    case 'updated': return c(e.conflicts.length === 0 ? `${e.from} moved on, and was brought into it` : `${e.from} moved on, and clashed with it in ${e.conflicts.length === 1 ? e.conflicts[0] : `${e.conflicts.length} files`}`)
    case 'blocked': return c(`It could not go on: ${brief(e.why)}`)
    case 'sent-back': return c(`You sent it back: ${brief(e.words)}`)
    case 'accepted': return c(`${e.by === 'you' ? 'You accepted it' : e.by === 'rule' ? 'Your rule accepted it' : 'It was merged outside the room'}, and it is in ${e.merged.into}`)
    case 'dropped': return c(`${e.by === 'you' ? 'You' : 'The lead'} dropped it: ${brief(e.why)}`)
  }
}
/** A merge outside the room is recorded when it is noticed, which can be days later. */
export const timeOf = (e: Told): number => (e.kind === 'accepted' ? e.merged.at : e.at)

export interface Trouble { /** It could not go on, which merging it answers. */ block?: true; at: number; text: string; from: Source; run?: { command: string; exitCode: number; at: number; outputId?: string } }

/** This event, when it is something going wrong. */
export function wentWrong(f: AnswerFacts, p: Piece, e: Told): Trouble | undefined {
  if (!(e.kind === 'blocked' || e.kind === 'found' || e.kind === 'sent-back' || (e.kind === 'read' && !e.clean) || (e.kind === 'updated' && e.conflicts.length > 0))) return undefined
  const t = told(f, p, e)
  return { ...(e.kind === 'blocked' ? { block: true as const } : {}), at: e.at, text: t.text, from: t.from[0], ...(e.kind === 'found' && e.check !== undefined ? { run: e.check } : {}) }
}

type Ran = NonNullable<TaskNow['receipt']>['checks'][number]
const failedRun = (p: Piece, run: Ran): Trouble => {
  const exitCode = typeof run.exitCode === 'number' ? run.exitCode : undefined
  return { at: run.at, text: sentence(exitCode === undefined ? `${run.command} failed` : ran({ command: run.command, exitCode })), from: runSource(p, run), ...(exitCode === undefined ? {} : { run: { command: run.command, exitCode, at: run.at, ...(run.outputId === undefined ? {} : { outputId: run.outputId }) } }) }
}
/** When it was blocked. Its step is older, and a room that ran out of record blocks with no event. */
export const blockedAt = (p: Piece): number => [...p.events].reverse().find((e) => e.kind === 'blocked')?.at ?? p.state.since

/** Everything wrong with it NOW. A run that failed is stronger than anybody's words about it, so it comes first; a block does not hide it. */
export function troublesNow(f: AnswerFacts, p: Piece): Trouble[] {
  if (p.state.stage === 'accepted' || p.state.stage === 'dropped') return []
  const run = p.task.receipt?.checks.filter((c) => c.outcome === 'failed' && c.onThisChange).sort((a, b) => b.at - a.at)[0]
  const out: Trouble[] = run === undefined ? [] : [failedRun(p, run)]
  if (p.state.blocked !== undefined) out.push({ at: blockedAt(p), text: sentence(`It cannot go on: ${brief(whenStopped(p.state.blocked, p.room.stopped !== undefined))}`), from: proofOf(p) })
  if (out.length > 0 || (p.state.stage !== 'fixing' && !p.state.stuck)) return out
  return [...p.events].reverse().flatMap((e) => wentWrong(f, p, e) ?? []).slice(0, 1)
}

/** The last thing that went wrong in a span, whether or not it was answered: from the room's record and from the runs, which the room only hears of when an agent reports one. */
export function pastTrouble(f: AnswerFacts, p: Piece, days = { from: -Infinity, to: Infinity }): Trouble | undefined {
  const runs = (p.task.receipt?.checks ?? []).filter((c) => c.outcome === 'failed' || (typeof c.exitCode === 'number' && c.exitCode !== 0)).map((c) => failedRun(p, c))
  return [...p.events.flatMap((e) => wentWrong(f, p, e) ?? []), ...runs].filter((t) => t.at >= days.from && t.at < days.to).sort((a, b) => b.at - a.at)[0]
}
/** What was done about it since, as the end of a sentence. "The work has gone on" is said only when somebody took it further. */
export function since(p: Piece, t: Trouble): string {
  const later = p.events.filter((e) => e.at > t.at)
  if (later.some((e) => ['built', 'fixed', 'changed', 'updated', 'held'].includes(e.kind) || (e.kind === 'read' && e.clean)) || (t.run !== undefined && p.task.receipt?.checks.some((c) => c.command === t.run?.command && c.exitCode === 0 && c.at > t.at) === true)) return ', and the work has gone on since'
  if (p.state.stage === 'dropped') return ', and the task was dropped after that'
  return p.state.stage !== 'accepted' ? '' : t.block === true ? ', and it was merged after that' : ', and it was merged with nothing recorded as done about it'
}

/* ── Cards ───────────────────────────────────────────────────────────────── */

export function workCard(f: AnswerFacts, p: Piece): Card {
  return {
    kind: 'work', id: `work:${p.itemId}`, roomId: p.room.id, itemId: p.itemId, title: p.task.title, line: sentence(p.task.line), mark: p.task.mark, from: proofOf(p),
    ...(p.task.changed === undefined ? {} : { changed: p.task.changed }), more: p.events.slice(-5).reverse().map((e) => told(f, p, e))
  }
}
export function runCard(p: Piece, run: NonNullable<Trouble['run']>): Card {
  return {
    kind: 'run', id: `run:${p.itemId}:${run.command}:${run.at}`, roomId: p.room.id, itemId: p.itemId, command: run.command, exitCode: run.exitCode, at: run.at, title: run.command,
    line: `${run.exitCode === 0 ? 'Passed' : `Failed with exit code ${run.exitCode}`}, on ${quoted(p.task.title)}.`, mark: run.exitCode === 0 ? 'done' : 'fail', from: runSource(p, run), more: [claim(`It was run on ${quoted(p.task.title)}`, proofOf(p), run.at)]
  }
}
export function agentCard(f: AnswerFacts, room: Room, agentId: AgentId): Card {
  const a = f.agent(room, agentId), from = agentSource(f, room, agentId)
  const has = piecesOf(f, { roomId: room.id }).filter((p) => p.state.agent === agentId)
  return {
    kind: 'agent', id: `agent:${room.id}:${agentId}`, roomId: room.id, agentId, ...(a.panelId === undefined ? {} : { panelId: a.panelId }), title: a.name, mark: a.mark, from,
    line: sentence(has[0] === undefined ? a.word : `${a.word}, with ${quoted(has[0].task.title)}`), more: has.map((p) => claim(`${quoted(p.task.title)}: ${p.task.line}`, proofOf(p)))
  }
}
