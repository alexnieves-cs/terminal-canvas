import { CLUSTER_OVERLAP, hasInvisible } from '../lesson-proposal'
import { lessonSignature, signatureOverlap } from '../lessons'
import { standingEvents } from './handover'
import { roomLine } from './text'
import { type AgentId, type HandoverEvent, type Room, type RoomNote, type RoomTold, type RuleSaid } from './types'

/**
 * M1241. WHAT A ROOM LEARNS FROM BEING CORRECTED.
 *
 * You send a change back with a sentence. That moment is already in the room's
 * record, so nothing is copied when it happens: a suggestion is WORKED OUT from
 * the record (`suggestionsOf`), from every door that sends work back, and is
 * gone when the sending back is taken back. It becomes a rule only when you say
 * so (`learn` in moves.ts), and only then does any agent hear of it.
 *
 * A rule in force is a note in your name. There is no second list.
 *
 * An agent can suggest one too, from a build that broke or a finding that came
 * up twice, by saying it in its report. It can do no more than that.
 */

/** Your notes are given to every agent, whole. More than this is more than anybody reads before they begin. */
export const RULES_MAX = 20
/** One sentence. */
export const RULE_TEXT_MAX = 300
/** Suggestions agents made that are shown at once: the newest. Yours are all shown. */
const AGENTS_SHOWN = 5
/** A rule nobody has needed for this long, though it was given to this many pieces of work, is offered for removal. */
export const IDLE_MS = 30 * 24 * 60 * 60_000
export const IDLE_WORK = 5

/** The moment that taught a rule, kept with it: the work it came from can leave the room. */
export interface Suggestion {
  /** Which event of which work, so a no is remembered and a yes is not asked again. */
  key: string
  itemId: string
  at: number
  /** Whose words. An agent's suggestion says so. */
  by: 'you' | AgentId
  /** What was said then. */
  words: string
  /** The rule, in words somebody can say yes to. */
  text: string
  /** It is only the beginning of what you said: that is longer than a rule can be. */
  cut?: true
  /** Who put it as a rule, when that was not you. */
  drafted?: AgentId
}

/** `event`: its place in the record of that work, which only ever grows. */
export const ruleKey = (itemId: string, event: number): string => `${itemId}/${event}`

/** One sentence a person can see all of, or null. Too long is null as well: half a sentence is another rule. */
export function ruleText(raw: string): string | null {
  // Two over: a cut that falls on a space loses the space, and what is left must still be too long.
  const text = roomLine(raw, RULE_TEXT_MAX + 2)
  return text === '' || text.length > RULE_TEXT_MAX || hasInvisible(raw.replace(/[\r\n\t]/g, ' ')) ? null : text
}

/** What you said when you sent it back, as a rule to start from. Longer than a rule can be: its beginning, and `cut` says so, because what was left out may be the "unless". */
function draftOf(words: string): { text: string; cut?: true } | null {
  // What joins two pictures into one cannot be seen either, and is nothing to refuse your sentence for.
  const said = words.replace(/\u200d/g, ''), whole = ruleText(said)
  if (whole !== null) return { text: whole }
  const text = ruleText(roomLine(said, RULE_TEXT_MAX).replace(/\s\S*$/, ''))
  return text === null ? null : { text, cut: true }
}

/** What a broken rule is called when the work goes back: in the rule's own words. */
const BROKEN = 'It breaks a rule of this room: '
export const brokenRule = (r: RuleSaid): string => `${BROKEN}“${r.text}”.${r.how === undefined ? '' : ` ${r.how}`}`

const like = (a: string, b: string): boolean => {
  const x = lessonSignature(a), y = lessonSignature(b)
  return Math.max(signatureOverlap(x, y), signatureOverlap(y, x)) >= CLUSTER_OVERLAP
}
/** Nearly the same sentence: what is close enough to have been said before. */
const alike = (a: string, b: string): boolean => {
  if (a.toLowerCase() === b.toLowerCase()) return true
  const x = lessonSignature(a), y = lessonSignature(b)
  return Math.min(signatureOverlap(x, y), signatureOverlap(y, x)) >= 0.6
}

const wrong = (e: HandoverEvent): string[] => (e.kind === 'found' ? e.findings : e.kind === 'read' && !e.clean ? e.said.split('\n') : [])

/** Whether other work in this room went wrong in the same way. A broken rule is left out: there is a rule for that already. */
export function cameUpBefore(room: Room, itemId: string, findings: readonly string[]): boolean {
  const before = room.handovers.filter((h) => h.itemId !== itemId).flatMap((h) => standingEvents(h.events).flatMap(wrong)).filter((b) => !b.startsWith(BROKEN))
  return findings.some((f) => !f.startsWith(BROKEN) && before.some((b) => like(f, b)))
}

/** What this room could learn, newest first: every time you sent something back, and what agents suggested. */
export function suggestionsOf(room: Room): Suggestion[] {
  if (room.reviewed === false) return []
  const settled = new Set([...room.memory.flatMap((n) => (n.taught === undefined ? [] : [n.taught.key])), ...(room.passed ?? []).map((p) => p.id)])
  const yours: Suggestion[] = [], theirs: Suggestion[] = []
  for (const h of room.handovers) {
    const live = standingEvents(h.events)
    live.forEach((e, i) => {
      if (e.kind !== 'sent-back' && e.kind !== 'found' && !(e.kind === 'read' && !e.clean)) return
      const key = ruleKey(h.itemId, h.events.indexOf(e))
      if (settled.has(key)) return
      // The next answer to it, before anything else went wrong.
      const after = live.slice(i + 1), end = after.findIndex((x) => x.kind === 'sent-back' || x.kind === 'found' || x.kind === 'read'), answer = (end === -1 ? after : after.slice(0, end)).find((x) => x.kind === 'fixed' && x.rule !== undefined)
      const drafted = answer?.kind === 'fixed' ? answer : undefined, rule = drafted?.rule
      if (e.kind === 'sent-back') {
        const draft = rule === undefined ? draftOf(e.words) : { text: rule }
        if (draft !== null) yours.push({ key, itemId: h.itemId, at: e.at, by: 'you', words: e.words, ...draft, ...(drafted === undefined ? {} : { drafted: drafted.agent }) })
      } else if (rule !== undefined && drafted !== undefined) theirs.push({ key, itemId: h.itemId, at: e.at, by: drafted.agent, words: e.kind === 'found' ? e.findings.join('\n') : e.said, text: rule, drafted: drafted.agent })
    })
  }
  const newest = (a: Suggestion, b: Suggestion): number => b.at - a.at
  const known = [...room.memory.filter((n) => n.by === 'you').map((n) => n.text), ...(room.passed ?? []).map((p) => p.text), ...yours.map((s) => s.text)]
  const fresh = theirs.sort(newest).filter((s) => { if (known.some((k) => alike(k, s.text))) return false; known.push(s.text); return true })
  return [...yours, ...fresh.slice(0, AGENTS_SHOWN)].sort(newest)
}

/* ── The rules in force ──────────────────────────────────────────────────── */

/** `from`: the room that lends it. */
export interface RuleInForce { note: RoomNote; from?: string; /** What an agent calls it when it says whether it is kept. */ code: string }

/** The same after a restart, and another one once the rule is reworded: a report on the old words says nothing of the new. */
export function ruleCode(note: Pick<RoomNote, 'id' | 'text'>): string {
  const of = `${note.id}\n${note.text}`
  let h = 0x811c9dc5
  for (let i = 0; i < of.length; i += 1) { h ^= of.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return `r-${h.toString(36).padStart(7, '0')}`
}

/** Every rule that holds in this room: its own, then what other rooms lend to all. Nobody has looked over a room that just arrived, so it lends nothing. */
export function rulesFor(rooms: readonly Room[], roomId: string): RuleInForce[] {
  const own = rooms.find((r) => r.id === roomId)?.memory.filter((n) => n.by === 'you') ?? []
  const lent = rooms.filter((r) => r.id !== roomId && r.reviewed !== false).flatMap((r) => r.memory.filter((n) => n.by === 'you' && n.everywhere === true).map((note) => ({ note, from: r.id })))
  return [...own.map((note) => ({ note })), ...lent].map((r) => ({ ...r, code: ruleCode(r.note) }))
}

export interface RuleLife {
  /** Who has been given it, newest last. */
  told: { agent: AgentId; itemId: string; roomId: string; at: number }[]
  /** The last time somebody checked for it, or found it broken. */
  mattered?: { at: number; agent: AgentId; itemId: string; roomId: string; kept: boolean; how?: string }
  /** Long enough without that, and given to enough work, to ask whether it is still needed. */
  idle: boolean
}

/** What a rule has done, from the record of every room: one that is lent works in all of them. */
export function lifeOf(rooms: readonly Room[], note: RoomNote, now: number): RuleLife {
  const told = rooms.flatMap((r) => (r.told ?? []).filter((t) => t.noteId === note.id).map((t) => ({ agent: t.agent, itemId: t.itemId, roomId: r.id, at: t.at }))).sort((a, b) => a.at - b.at)
  // Given again after it was reworded is still given once.
  const last = new Map(told.map((t) => [`${t.roomId}\n${t.agent}\n${t.itemId}`, t]))
  let mattered: RuleLife['mattered']
  for (const r of rooms) for (const h of r.handovers) for (const e of standingEvents(h.events)) {
    if (e.kind !== 'found' && e.kind !== 'held' && e.kind !== 'read') continue
    const said = e.rules?.find((x) => x.noteId === note.id)
    if (said !== undefined && e.at >= (mattered?.at ?? 0)) mattered = { at: e.at, agent: e.agent, itemId: h.itemId, roomId: r.id, kept: said.kept, ...(said.how === undefined ? {} : { how: said.how }) }
  }
  const since = Math.max(note.at, note.keptAt ?? 0, mattered?.at ?? 0)
  const idle = now - since >= IDLE_MS && new Set(told.filter((t) => t.at >= since).map((t) => t.itemId)).size >= IDLE_WORK
  return { told: told.filter((t) => last.get(`${t.roomId}\n${t.agent}\n${t.itemId}`) === t), ...(mattered === undefined ? {} : { mattered }), idle }
}

export const TOLD_MAX = 1000

/** An agent has been given these. A fact, not a move: nothing to undo and nobody to ask why. */
export function noteTold(room: Room, t: { agent: AgentId; itemId: string; at: number; rules: readonly RuleInForce[] }): Room {
  const mine = (x: RoomTold): boolean => x.agent === t.agent && x.itemId === t.itemId && t.rules.some((r) => r.code === x.code)
  return { ...room, told: [...(room.told ?? []).filter((x) => !mine(x)), ...t.rules.map((r) => ({ noteId: r.note.id, code: r.code, agent: t.agent, itemId: t.itemId, at: t.at }))].slice(-TOLD_MAX) }
}

/** The one code in what an agent wrote where a code belongs, whatever it put around it. Two of them name no rule. */
export function codeIn(said: string): string | undefined {
  const all = new Set(said.toLowerCase().match(/(?<![0-9a-z])r-[0-9a-z]{7}(?![0-9a-z])/g))
  return all.size === 1 ? [...all][0] : undefined
}
const bare = (text: string): string => text.trim().toLowerCase().replace(/^["'“]+|["'”.!]+$/g, '')
/** By its code, or by the rule itself. */
const names = (r: RuleInForce, said: string): boolean => codeIn(said) === r.code || bare(said) === bare(r.note.text)
export interface SaidOfRule { rule: string; kept: boolean; how?: string }

/** What an agent said about the rules, in the room's own names for them, and what it said of rules that are not here. */
export function rulesSaid(rules: readonly RuleInForce[], said: readonly SaidOfRule[]): { said: RuleSaid[]; unknown: SaidOfRule[] } {
  return {
    said: rules.flatMap((r) => {
      const all = said.filter((x) => names(r, x.rule))
      if (all.length === 0) return []
      // Said both ways, it is broken: that is the one somebody has to look at.
      const one = all.find((x) => !x.kept) ?? (all[0] as SaidOfRule)
      return [{ noteId: r.note.id, text: r.note.text, kept: one.kept, ...(one.how === undefined ? {} : { how: one.how }) }]
    }),
    unknown: said.filter((x) => !rules.some((r) => names(r, x.rule)))
  }
}
