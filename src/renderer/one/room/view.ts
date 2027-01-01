import { toolArgument, toolVerb } from '@renderer/chat/chat-model'
import type { ChatState } from '@renderer/chat/chat-store'
import { READ_CLEAN, reportOf } from './words'
import { ROOM_TEXT_MAX, handoverOpen, handoverState, standingEvents, type AgentId, type HandoverEvent, type HandoverStage, type Room, type WaitingItem } from '@shared/rooms'

/**
 * M1112. What the room shows, worked out from its record and nothing else.
 *
 * Every line between the agents is an event somebody recorded, in the words of
 * whoever said it. There is no line for what the app did not see.
 */

export type Speaker = AgentId | 'you'
export interface Line { key: string; at: number; itemId: string; from: Speaker; to?: Speaker; text: string; /** In Markdown, all that was said, where `text` is only part of it. One for each thing that was found. */ whole?: readonly string[]; /** As long as the record keeps, so there may have been more. */ cut?: true; /** The app read this off the rules it gave: an agent that only writes the sentence does not get it. */ breaks?: true }

const LINE_MAX = 220
const HELD = 'I could not break it, and its checks pass. Read it cold: I will not say how it works.', CLEAN = 'I read it cold and would keep it.'

/** Only what Markdown reads as a mark: `a > b` and `add_two_numbers` are what somebody wrote. */
const unmarked = (text: string): string => text.replace(/\{\s*"verdict"[\s\S]*$/, ' ').replace(/^\s*(#{1,6}|>|[-•*])\s+/gm, '').replace(/`+([^`]*)`+/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|[\s(])([*_])(?=\S)([^*_]*\S)\2(?=$|[\s).,;:!?])/gm, '$1$3').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim()

/** An agent's own words as one short line: no Markdown, and whole sentences while they fit. */
export function plainly(text: string, max = LINE_MAX): string {
  const flat = unmarked(text.replace(/```[\s\S]*?(```|$)/g, ' ')) || unmarked(text.replace(/```\w*/g, ' '))
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '))
  return end > max / 3 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' ') === -1 ? max : cut.lastIndexOf(' '))}…`
}

/* The record trims after it cuts, so one that was cut can be a few letters under the limit. */
/** A form at the end that nobody asked this one for. Between words it stays: what follows it was said too. */
const FORM = /\s*(?:```\w*\s*)?\{\s*"verdict"[^{}]*\}?\s*(?:```)?\s*$/
/** All of it, where the line leaves something out. What the machine reads is not something it said. */
function wholeOf(said: readonly string[], shown: string): readonly string[] | undefined {
  const all = said.map((s) => reportOf(s, false).text.replace(FORM, '').trim()).filter((s) => s !== '')
  return all.length > 1 || all.some((s) => s.includes('```') || /\{\s*"verdict"/.test(s) || plainly(s, Infinity) !== shown) ? all : undefined
}

/** Who had it before each step, so that "Bram to Ada" is who really got it. */
function linesOf(itemId: string, events: readonly HandoverEvent[]): Line[] {
  const out: Line[] = []
  let builder: AgentId | undefined
  events.forEach((e, i) => {
    const key = `${itemId}/${i}`
    const next = events.slice(i + 1).find((x) => x.kind === 'assigned')
    const to = next?.kind === 'assigned' ? next.agent : undefined
    const line = (from: Speaker, text: string, whom?: Speaker, said: readonly string[] = []): void => { const whole = wholeOf(said, text); out.push({ key, at: e.at, itemId, from, text, ...(whole === undefined ? {} : { whole }), ...(whole !== undefined && (e.kind === 'found' ? e.findings : 'said' in e ? [e.said ?? ''] : []).some((s) => s.length >= ROOM_TEXT_MAX - 8) ? { cut: true as const } : {}), ...((e.kind === 'found' || e.kind === 'read') && e.rules?.some((r) => !r.kept) ? { breaks: true as const } : {}), ...(whom === undefined || whom === from ? {} : { to: whom }) }) }
    switch (e.kind) {
      case 'built': builder = e.agent; line(e.agent, plainly(e.said ?? '') || 'I built it. Try to break it.', to, [e.said ?? '']); break
      case 'fixed': builder = e.agent; line(e.agent, plainly(e.said ?? '') || 'Fixed. Try again.', to, [e.said ?? '']); break
      case 'found': line(e.agent, plainly(e.findings[0] ?? '') + (e.findings.length > 1 ? ` And ${e.findings.length - 1} more.` : ''), to ?? builder, e.findings); break
      case 'held': line(e.agent, HELD, to, e.said === undefined || e.said === '' ? [] : [`${HELD}\n\n${e.said}`]); break
      case 'read': line(e.agent, e.clean ? CLEAN : plainly(e.said), e.clean ? 'you' : to ?? builder, !e.clean ? [e.said] : e.said === READ_CLEAN ? [] : [`${CLEAN}\n\n${e.said}`]); break
      case 'sent-back': line('you', e.words, to ?? builder); break
      case 'changed': if (e.by === 'you') line('you', 'You changed it yourself, so it is checked again.'); else if (e.agent !== undefined) line(e.agent, 'I changed the work, so it is checked again.'); break
      case 'updated': if (builder !== undefined) line(builder, e.conflicts.length === 0 ? `${e.from} moved on, so my work now has it too and is checked again.` : `${e.from} changed ${e.conflicts.length === 1 ? 'a file' : `${e.conflicts.length} files`} I changed too, and the two do not fit together, so that is settled first.`, e.conflicts.length === 0 ? to : undefined); break
      case 'accepted': if (e.by === 'you') line('you', `Accepted. It is in ${e.merged.into}.`); break
      default: break
    }
  })
  return out
}

/** What they said to each other, newest last. */
export function talkOf(room: Room, max = 40): Line[] {
  return room.handovers.flatMap((h) => linesOf(h.itemId, standingEvents(h.events))).sort((a, b) => a.at - b.at).slice(-max)
}

export type Job = 'building' | 'fixing' | 'breaking' | 'reading' | 'waiting for you' | 'stopped' | 'free' | 'away'
export interface SeatView { agentId: AgentId; panelId?: string; job: Job; itemId?: string; tone: 'work' | 'check' | 'need' | 'idle' }

const JOB: Partial<Record<HandoverStage, { job: Job; tone: SeatView['tone'] }>> = {
  building: { job: 'building', tone: 'work' }, fixing: { job: 'fixing', tone: 'work' }, breaking: { job: 'breaking', tone: 'check' }, reading: { job: 'reading', tone: 'check' }
}

/** Everybody in the room, in the order they were hired, and what each has in its hands. `on`: that one is in a turn, so it has not stopped whatever you asked. */
export function seatsOf(room: Room, waiting: readonly WaitingItem[], on: (panelId: string) => boolean = () => false): SeatView[] {
  const has = new Map<AgentId, { itemId: string; stage: HandoverStage }>()
  for (const h of room.handovers) { const s = handoverState(h); if (handoverOpen(s) && s.agent !== undefined) has.set(s.agent, { itemId: h.itemId, stage: s.stage }) }
  const asks = new Set(waiting.flatMap((w) => ('agentId' in w ? [w.agentId] : [])))
  return room.team.map((seat): SeatView => {
    const mine = has.get(seat.agentId), base = { agentId: seat.agentId, ...(seat.panelId === undefined ? {} : { panelId: seat.panelId }), ...(mine === undefined ? {} : { itemId: mine.itemId }) }
    if (seat.lentTo !== undefined) return { ...base, job: 'away', tone: 'idle' }
    if (asks.has(seat.agentId)) return { ...base, job: 'waiting for you', tone: 'need' }
    if (mine !== undefined && room.stopped !== undefined && !(seat.panelId !== undefined && on(seat.panelId))) return { ...base, job: 'stopped', tone: 'idle' }
    return { ...base, ...((mine === undefined ? undefined : JOB[mine.stage]) ?? { job: 'free', tone: 'idle' }) }
  })
}

/** Who brings a waiting item to the person: whoever asked, else whoever did the last thing to it. */
export function bringerOf(room: Room, w: WaitingItem): AgentId | undefined {
  if ('agentId' in w) return w.agentId
  const h = room.handovers.find((x) => x.itemId === w.itemId)
  if (h === undefined) return undefined
  const s = handoverState(h)
  if (w.kind === 'decide' && s.builder !== undefined) return s.builder
  for (const e of [...standingEvents(h.events)].reverse()) if ('agent' in e && e.agent !== undefined) return e.agent
  return undefined
}

/** How it got here, in one sentence with their names: only what the record says. */
export function storyOf(room: Room, itemId: string, name: (a: AgentId) => string): string {
  const h = room.handovers.find((x) => x.itemId === itemId)
  if (h === undefined) return ''
  const s = handoverState(h), events = standingEvents(h.events)
  const breaks = events.filter((e): e is Extract<HandoverEvent, { kind: 'found' }> => e.kind === 'found')
  const held = events.filter((e): e is Extract<HandoverEvent, { kind: 'held' }> => e.kind === 'held').pop()
  const read = events.filter((e): e is Extract<HandoverEvent, { kind: 'read' }> => e.kind === 'read').pop()
  const out: string[] = []
  const who = [...new Set(breaks.map((e) => e.agent))].map(name), fixed = events.map((e) => e.kind).lastIndexOf('fixed') > events.map((e) => e.kind).lastIndexOf('found')
  if (breaks.length > 0) out.push(`${who.length < 3 ? who.join(' and ') : `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}`} broke it ${breaks.length === 1 ? 'once' : breaks.length === 2 ? 'twice' : `${breaks.length} times`}${s.builder === undefined || !fixed ? '' : ` and ${name(s.builder)} fixed it`}.`)
  else if (held !== undefined) out.push(`${name(held.agent)} could not break it.`)
  if (read?.clean === true) out.push(`${name(read.agent)} read it cold and would keep it.`)
  return out.join(' ')
}

/** What it is doing now, in a line: its last word, or the tool it reached for since. Undefined when it has done nothing. */
export function doingOf(chat: Pick<ChatState, 'turns'>): string | undefined {
  for (const t of [...chat.turns].reverse()) {
    if (t.role !== 'assistant') return undefined
    for (const b of [...t.blocks].reverse()) {
      if (b.type === 'tool_use') return plainly(`${toolVerb(b.name)} ${toolArgument(b.input)}`, 90)
      if (b.type === 'text' && plainly(b.text) !== '') return plainly(b.text, 90)
    }
  }
  return undefined
}
