import type { StateTone } from '../redesign-contracts'

/**
 * M920. What drives each part of the watch movement, as rules with no React
 * and no three.js in them, so `verify:movement` runs every one in plain node.
 *
 * The one rule over all of them: A PART WITH NO RECORDED SOURCE IS LEFT OUT.
 * An agent whose context was never measured has no mainspring barrel; it does
 * not get a full one, which would be a claim. The movement is a way of reading
 * what the app already knows, so anything it drew beyond that would be
 * decoration a person could mistake for news.
 */
export type CheckLamp = 'passed' | 'failed' | 'running' | 'stale'

export interface MovementAgent {
  id: string
  name: string
  /** "Claude", "Codex": which tool this is. */
  tool: string
  tone: StateTone
  word: string
  task?: { id: string; title: string }
  /** Absent with no plan. */
  steps?: { done: number; total: number }
  /** 0–1 of the context window still free. Absent when it was never measured. */
  contextLeft?: number
  /** The task's own checks, newest run of each command. Absent when none were recorded. */
  checks?: readonly { label: string; state: CheckLamp }[]
  /** Another agent this one is waiting on. */
  heldBy?: string
  /** Set once the task this agent worked on is in the main branch. */
  accepted?: { into: string; at: number }
  /** How many things the feed recorded from it in the last minute. */
  recent: number
}

/** What each part does right now. `null` is a part that is not there. */
export interface Drive {
  /** The balance swings and the train runs. */
  running: boolean
  /** Ticks a second. The busier the last minute's record, the quicker the beat. */
  rate: number
  /** How many of the three train wheels are gilded. `null`: no plan, so plain steel that says nothing. */
  gilded: 0 | 1 | 2 | 3 | null
  barrel: number | null
  lamps: readonly CheckLamp[]
  /** The pinion is down on the great wheel. */
  engaged: boolean
  /** The blue stop lever rests on the balance. */
  stopped: boolean
  /** The balance's light breathes: a person is wanted. */
  calling: boolean
}

export const SLOW_BEAT = 1.2
export const QUICK_BEAT = 4

/** Check lamps past this many would run into the next seat; the card still lists every check. */
export const MAX_LAMPS = 5

export function driveOf(a: MovementAgent): Drive {
  const running = a.tone === 'working' || a.tone === 'starting'
  const calling = a.tone === 'needs-you'
  return {
    running,
    rate: running ? Math.min(QUICK_BEAT, SLOW_BEAT + a.recent * 0.14) : 0,
    gilded: a.steps === undefined || a.steps.total === 0 ? null : (gildedOf(a.steps.done, a.steps.total)),
    barrel: a.contextLeft === undefined ? null : Math.min(1, Math.max(0, a.contextLeft)),
    // A failure is never the lamp that did not fit.
    lamps: [...(a.checks ?? [])].sort((x, y) => Number(y.state === 'failed') - Number(x.state === 'failed')).slice(0, MAX_LAMPS).map((c) => c.state),
    // An agent back at work, or asking, has left the great wheel whatever its last task did.
    engaged: a.accepted !== undefined && !running && !calling,
    stopped: a.heldBy !== undefined && !running,
    calling
  }
}

/** All three only when every step is done, and one as soon as any is: thirds would say "finished" at 5 of 6. */
function gildedOf(done: number, total: number): 0 | 1 | 2 | 3 {
  if (done <= 0) return 0
  if (done >= total) return 3
  return done * 2 >= total ? 2 : 1
}

export interface HoldInput {
  id: string
  tone: StateTone
}

/** Nothing is going on and nobody is wanted: its light is turned down. */
export function isQuiet(tone: StateTone): boolean {
  return tone === 'idle' || tone === 'asleep' || tone === 'none' || tone === 'kind'
}

/**
 * Who holds whom. `waits` is every recorded dependency, from a plan step whose
 * owner needs another owner's step first, or an armed handoff between panels.
 * It is a HOLD only while the first agent is the one that stopped to ask and
 * the second is not working: a dependency on an agent that is getting on with
 * it is a plan, not a problem.
 */
export function holdsOf(agents: readonly HoldInput[], waits: readonly { id: string; on: string }[]): Map<string, string> {
  const tone = new Map(agents.map((a) => [a.id, a.tone]))
  const out = new Map<string, string>()
  for (const { id, on } of waits) {
    if (id === on || out.has(id)) continue
    const mine = tone.get(id)
    if (mine === undefined || mine === 'working' || mine === 'starting' || mine === 'needs-you') continue
    if (tone.get(on) === 'needs-you') out.set(id, on)
  }
  return out
}

/** Great-wheel notches: one for each different task in the main branch. */
export function acceptedTasks(tasks: readonly { id: string; merged?: { at: number } }[], at = Infinity): number {
  return tasks.filter((t) => t.merged !== undefined && t.merged.at <= at).length
}

/** The order agents are read in, by eye and by Tab: who needs a person first, then who is working, then the rest as they were made. */
export function readingOrder(agents: readonly MovementAgent[]): MovementAgent[] {
  const rank = (a: MovementAgent): number => (a.tone === 'needs-you' ? 0 : a.tone === 'exited' ? 1 : a.heldBy !== undefined ? 2 : a.tone === 'working' || a.tone === 'starting' ? 3 : 4)
  return agents.map((a, i) => ({ a, i })).sort((x, y) => rank(x.a) - rank(y.a) || x.i - y.i).map((x) => x.a)
}

/** One line for the agent, the same facts the parts show: what a screen reader hears and the list prints. */
export function movementLine(a: MovementAgent, nameOf: (id: string) => string | undefined): string {
  const parts = [a.word]
  if (a.heldBy !== undefined) parts.push(`waiting on ${nameOf(a.heldBy) ?? 'another agent'}`)
  if (a.steps !== undefined && a.steps.total > 0) parts.push(`${a.steps.done} of ${a.steps.total} steps done`)
  if (a.contextLeft !== undefined) parts.push(`${Math.round(a.contextLeft * 100)}% of its context left`)
  if (a.checks !== undefined && a.checks.length > 0) {
    const failed = a.checks.filter((c) => c.state === 'failed').length
    const passed = a.checks.filter((c) => c.state === 'passed').length
    if (failed > 0) parts.push(`${failed} ${failed === 1 ? 'check' : 'checks'} failed`)
    if (passed > 0) parts.push(`${passed} ${passed === 1 ? 'check' : 'checks'} passed`)
  }
  if (a.accepted !== undefined) parts.push(`accepted into ${a.accepted.into}`)
  return parts.join(', ')
}

/**
 * What the plate says under the glass: an agent's name without its tool, which
 * the plate's place and the card already say. "Claude — recipe export" and
 * "Claude — photo upload" both cut to "Claude…" on a small plate.
 */
export function plateName(name: string, tool: string): string {
  const cut = /^\s*([\p{L}\d .()-]{2,24}?)\s*(?:\u2014|\u2013|\u00b7|:|\|)\s+(.+)$/u.exec(name)
  if (cut === null) return name
  const lead = (cut[1] as string).toLowerCase()
  const known = tool.toLowerCase().split(/[\s(-]/)[0] as string
  return known !== '' && lead.startsWith(known) ? (cut[2] as string) : name
}

/**
 * M923. What each plate is engraved with. Two agents in one folder have the
 * same name once the tool is off it, so those carry the tool under it, and a
 * number too when the tool is also the same. A name nobody shares stays alone:
 * a line that tells nothing apart is only smaller letters.
 */
export function plateTexts(agents: readonly { id: string; name: string; tool: string }[]): Map<string, { name: string; under?: string }> {
  const named = agents.map((a) => ({ ...a, name: plateName(a.name, a.tool) }))
  const same = (a: { name: string }, b: { name: string }): boolean => a.name.trim().toLowerCase() === b.name.trim().toLowerCase()
  return new Map(named.map((a) => {
    const others = named.filter((b) => same(a, b))
    if (others.length === 1) return [a.id, { name: a.name }]
    const twins = others.filter((b) => b.tool === a.tool)
    const tool = a.tool.charAt(0).toUpperCase() + a.tool.slice(1)
    return [a.id, { name: a.name, under: twins.length === 1 ? tool : `${tool} ${twins.findIndex((b) => b.id === a.id) + 1}` }]
  }))
}

/** The agents in the past: the feed's own record of that moment, and nothing it did not record. */
export function pastAgent(a: MovementAgent, then: { tone: StateTone; word: string; recent: number }, at: number): MovementAgent {
  const { id, name, tool, task } = a
  return {
    id, name, tool, ...then,
    ...(task === undefined ? {} : { task }),
    ...(a.accepted !== undefined && a.accepted.at <= at ? { accepted: a.accepted } : {})
  }
}
