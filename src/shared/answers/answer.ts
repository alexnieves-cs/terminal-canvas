import { sameReviewIdentity } from '../review-identity'
import type { AgentId, Room } from '../rooms'
import { agentCard, agentSource, claim, piecesOf, proofOf, readRooms, pastTrouble, runCard, since, sources, timeOf, told, touched, troublesNow, wide, workCard, blockedAt, type Piece, type Trouble } from './record'
import type { Answer, AnswerFacts, AnswerMark, Card, Claim, Question, Source, Subject } from './types'
import { ago, brief, count, listed, money, quoted, sentence, whenStopped } from './words'

/**
 * M1230. A question the record answers, answered from the record, with no
 * model. A sentence or two, and one card or two; what does not fit is counted,
 * never dropped without a word.
 *
 * Three things it will not do, because each reads as an answer and is not one:
 * call work safe, call a cost nobody reported zero, and call "I have not read
 * that" nothing.
 */

const CARDS = 2

export function answer(q: Question, f: AnswerFacts): Answer {
  const { roomId, itemId, agentId } = q.about
  const none = itemId !== undefined && piecesOf(f, q.about).length === 0
  // Left out, and said so: what an unread room says happened is only what its file says.
  const left = f.rooms.filter((r) => r.reviewed === false && (itemId === undefined ? roomId === undefined || r.id === roomId : none && (r.plan.some((w) => w.itemId === itemId) || r.handovers.some((h) => h.itemId === itemId))))
  const one = left.length === 1
  const out: Claim[] = left.length === 0 ? [] : [{ text: `${listed(left.map((r) => r.name))} came from somewhere else and you have not looked ${one ? 'it' : 'them'} over, so ${one ? 'it is' : 'they are'} left out.`, from: sources(left.map((r): Source => ({ at: 'room', roomId: r.id })), { at: 'floor' }) }]
  if (left.length > 0 && (none || roomId !== undefined)) return { topic: q.topic, say: out, cards: [] }
  const a: Part = none
    ? { say: [], cards: [], unknown: { say: 'No room has worked on that, so nothing is recorded about it.', tells: 'Start it as work, and what happens to it is recorded from then on.' } }
    : roomId !== undefined && !f.rooms.some((r) => r.id === roomId)
      ? { say: [], cards: [], unknown: { say: 'That room is closed.', tells: agentId === undefined ? 'Its tasks are still on the board.' : 'Ask about the agent by name.' } }
      : TOPICS[q.topic](q, f)
  return { topic: q.topic, ...a, say: [...a.say, ...out], cards: distinct(a.cards).slice(0, CARDS) }
}
type Part = Omit<Answer, 'topic'>
const distinct = (cards: readonly Card[]): Card[] => cards.filter((c, i) => cards.findIndex((x) => x.id === c.id) === i)
const names = (ps: readonly Piece[]): string => listed(ps.map((p) => quoted(p.task.title)))
const proofs = (ps: readonly Piece[], about: Subject): readonly [Source, ...Source[]] => sources(ps.map(proofOf), wide(about))
const verb = (n: number): string => (n === 1 ? 'is' : 'are')
/** Where the question is about, as the end of a sentence. */
const within = (about: Subject, f: AnswerFacts): string => (about.roomId === undefined ? '' : ` in ${f.rooms.find((r) => r.id === about.roomId)?.name ?? 'that room'}`)

/** The days a question asks about, and how to say them on the day it is read. A kept answer is still about its own day. */
function daysOf(q: Question, f: AnswerFacts): { from: number; to: number; say: string } {
  const that = f.day(q.askedAt), still = f.now >= that.from && f.now < that.to
  const before = f.day(that.from - 1)
  switch (q.period) {
    case 'day': return { ...that, say: still ? 'today' : 'on the day you asked' }
    case 'yesterday': return { ...before, say: still ? 'yesterday' : 'the day before you asked' }
    case 'since': return { from: before.from, to: that.to, say: still ? 'since yesterday' : 'on the day you asked or the day before' }
    case 'week': return { from: f.day(that.from - 6 * 86_400_000 + 43_200_000).from, to: that.to, say: still ? 'in the last 7 days' : 'in the 7 days before you asked' }
    case 'all': return { from: -Infinity, to: Infinity, say: 'so far' }
  }
}

/* ── What changed? ───────────────────────────────────────────────────────── */

/** An event that moved the work itself. Being handed to somebody did not. */
const moved = (e: Piece['events'][number], by?: AgentId): boolean => ['built', 'fixed', 'changed', 'updated', 'accepted'].includes(e.kind) && (by === undefined || ('agent' in e && e.agent === by))

function changed(q: Question, f: AnswerFacts): Part {
  const days = daysOf(q, f), ps = piecesOf(f, q.about, true), by = q.about.agentId, merges = q.only === 'merged'
  const news = ps.map((p) => ({ p, all: p.events.filter((e) => (merges ? e.kind === 'accepted' : moved(e, by))) })).filter((x) => x.all.length > 0).map((x) => ({ ...x, at: Math.max(...x.all.map(timeOf)) })).sort((a, b) => b.at - a.at)
  const inDays = once(news.map((x) => ({ ...x, seen: x.all.filter((e) => timeOf(e) >= days.from && timeOf(e) < days.to) })).filter((x) => x.seen.length > 0))
  const who = by === undefined ? '' : nameOf(by, f)
  if (inDays.length === 0) {
    const nothing: Claim = { text: `${merges ? (by === undefined ? 'Nothing was merged' : `Nothing ${who} worked on was merged`) : by === undefined ? 'No work has changed' : `${who} has not changed any work`}${within(q.about, f)} ${days.say}.`, from: proofs(q.about.itemId === undefined ? [] : ps, q.about) }
    const last = q.loose === true ? news[0] : undefined
    if (last === undefined) return { say: [nothing], cards: [] }
    return { say: [nothing, claim(`The last to ${merges ? 'be merged' : 'change'} was ${quoted(last.p.task.title)}, ${ago(last.at, f.now)}`, proofOf(last.p), last.at)], cards: [workCard(f, last.p)] }
  }
  const one = inDays.length === 1 || q.about.itemId !== undefined ? inDays[0] : undefined
  if (one !== undefined) {
    const e = [...one.seen].sort((a, b) => timeOf(b) - timeOf(a))[0] as Piece['events'][number]
    const c = one.p.task.changed
    // Merged in one room and built again in another: the second does not hide the first.
    const into = merges ? undefined : news.filter((y) => y.p.itemId === one.p.itemId).flatMap((y) => y.p.events.filter((x) => x.kind === 'accepted' && x !== e && timeOf(x) >= days.from && timeOf(x) < days.to).map((x) => ({ p: y.p, e: x })))[0]
    return { say: [{ ...claim(`${quoted(one.p.task.title)} ${merges ? 'was merged' : 'changed'}${merges && q.period === 'all' ? '' : ` ${days.say}`}${c === undefined ? '' : `. It is ${count(c.files, 'file')} now, with ${count(c.added, 'line')} added and ${c.removed} removed`}`, proofOf(one.p)) }, ...(into === undefined ? [] : [told(f, into.p, into.e)]), told(f, one.p, e)], cards: [workCard(f, one.p)] }
  }
  // Merged in one room and built again in another is still merged: every room it was in is asked, not only the last to touch it.
  const merged = inDays.flatMap((x) => news.filter((y) => y.p.itemId === x.p.itemId).find((y) => y.p.events.some((e) => e.kind === 'accepted' && timeOf(e) >= days.from && timeOf(e) < days.to))?.p ?? [])
  const rest = inDays.map((x) => x.p).filter((p) => !merged.some((m) => m.itemId === p.itemId))
  const say: Claim[] = []
  if (merged.length > 0) say.push({ text: `${count(merged.length, 'task was', 'tasks were')} merged${within(q.about, f)} ${days.say}: ${names(merged)}.`, from: proofs(merged, q.about) })
  // A kept answer may be read once one of these has been merged since.
  const open = rest.every((p) => p.state.stage !== 'accepted') ? ` and ${verb(rest.length)} not merged` : ''
  if (rest.length > 0) say.push({ text: `${merged.length > 0 ? `${rest.length} more` : count(rest.length, 'task')} changed${merged.length > 0 ? '' : `${within(q.about, f)} ${days.say}`}${open}: ${names(rest)}.`, from: proofs(rest, q.about) })
  return { say, cards: [...merged, ...rest].map((p) => workCard(f, p)) }
}

/** A task that was in two rooms is one task: the first of these speaks for it. */
const once = <T extends { p: Piece }>(xs: readonly T[]): T[] => xs.filter((x, i) => xs.findIndex((y) => y.p.itemId === x.p.itemId) === i)

function nameOf(agent: AgentId, f: AnswerFacts): string {
  const room = f.rooms.find((r) => r.team.some((s) => s.agentId === agent)) ?? f.rooms[0]
  return room === undefined ? 'That agent' : f.agent(room, agent).name
}

/* ── Why did it fail? ────────────────────────────────────────────────────── */

function failed(q: Question, f: AnswerFacts): Part {
  const ps = piecesOf(f, q.about), all = piecesOf(f, q.about, true), days = daysOf(q, f), one = q.about.itemId !== undefined
  const past = (span?: { from: number; to: number }): { p: Piece; t: Trouble }[] => once(all.flatMap((p) => { const t = pastTrouble(f, p, span); return t === undefined ? [] : [{ p, t }] }).sort((a, b) => b.t.at - a.t.at))
  const now = ps.map((p) => ({ p, ts: troublesNow(f, p) }))
  // One task tells everything wrong with it. Several tell the worst of each.
  const wrong = q.period !== 'all' ? past(days) : one ? now.flatMap(({ p, ts }) => ts.map((t) => ({ p, t }))) : now.flatMap(({ p, ts: [t] }) => (t === undefined ? [] : [{ p, t }])).sort((a, b) => b.t.at - a.t.at)
  const cards = (x: (typeof wrong)[number]): Card[] => [...(x.t.run === undefined ? [] : [runCard(x.p, x.t.run)]), workCard(f, x.p)]
  if (wrong.length > 0) {
    const [first, second] = wrong as [(typeof wrong)[number], (typeof wrong)[number] | undefined]
    const say = [first, second].flatMap((x): Claim[] => (x === undefined ? [] : [claim(one ? x.t.text : aboutIt(x.p, x.t.text), x.t.from, x.t.at)]))
    if (wrong.length > 2) say.push({ text: `${wrong.length - 2} more ${q.period === 'all' ? `${wrong.length === 3 ? 'has' : 'have'} something wrong too` : 'went wrong too'}: ${names(wrong.slice(2).map((x) => x.p))}.`, from: proofs(wrong.slice(2).map((x) => x.p), q.about) })
    return { say, cards: second === undefined || one ? cards(first) : [cards(first)[0] as Card, cards(second)[0] as Card] }
  }
  const none: Claim = { text: q.period === 'all' ? `Nothing recorded${one ? ' about it' : within(q.about, f)} is failing now.` : `Nothing${within(q.about, f)} is recorded as failing ${days.say}.`, from: proofs(one ? ps : [], q.about) }
  // A folder nobody has read may hold a run that failed.
  const dark = ps.filter((p) => p.planned && p.task.receipt === undefined && p.state.change !== undefined && p.state.stage !== 'accepted' && p.state.stage !== 'dropped')
  const unknown = dark.length === 0 ? {} : { unknown: { say: `The runs of ${names(dark)} have not been read, so one that failed there would not show here.`, tells: 'Opening its proof reads them.' } }
  const old = q.period === 'all' ? past()[0] : undefined
  if (old === undefined) return { say: [none], cards: one && ps[0] !== undefined ? [workCard(f, ps[0])] : [], ...unknown }
  return { say: [none, claim(`The last trouble was ${one ? '' : `with ${quoted(old.p.task.title)}, `}${ago(old.t.at, f.now)}${since(old.p, old.t)}. ${old.t.text}`, old.t.from, old.t.at)], cards: cards(old), ...unknown }
}
/** A sentence about a task, in an answer about several. */
const aboutIt = (p: Piece, text: string): string => (text.startsWith('It ') ? `${quoted(p.task.title)} ${text.slice(3)}` : `${quoted(p.task.title)}: ${lower(text)}`)
/** The start of a sentence, inside another. A name keeps its capital. */
const lower = (s: string): string => s.replace(/^(It|You|The)\b/, (w) => w.toLowerCase())

/* ── What did it cost? ───────────────────────────────────────────────────── */

function cost(q: Question, f: AnswerFacts): Part {
  const { itemId, roomId, agentId } = q.about
  // Spent only in rooms nobody has looked over: left out here as it is everywhere.
  const theirs = (r: AnswerFacts['spent'][number]): boolean => r.roomIds.length > 0 && r.roomIds.every((id) => f.rooms.some((x) => x.id === id && x.reviewed === false))
  const rows = f.spent.filter((r) => !theirs(r) && (itemId !== undefined ? r.itemIds.includes(itemId) : agentId !== undefined ? r.agentId === agentId : roomId === undefined || r.roomIds.includes(roomId)))
  // Whoever worked on it, or has it now, and has no conversation recorded as doing it: without a word about them, what the others cost reads as all of it.
  const lost = agentId !== undefined && itemId === undefined ? [] : [...new Map(piecesOf(f, q.about, true).flatMap((p) => p.events.flatMap((e) => ('agent' in e && e.agent !== undefined && (e.kind !== 'assigned' || e.agent === p.state.agent) && !rows.some((r) => r.agentId === e.agent) ? [[e.agent, p.room] as const] : [])))).entries()]
  // A conversation that did other things as well has one price for all of it.
  const whole = itemId === undefined && (agentId !== undefined || roomId === undefined)
  // One that also worked in a room nobody has looked over is priced with what it did there.
  const mixed = (r: AnswerFacts['spent'][number]): boolean => r.roomIds.some((id) => f.rooms.some((x) => x.id === id && x.reviewed === false))
  const shared = rows.filter((r) => mixed(r) || (!whole && (itemId !== undefined ? r.itemIds.length > 1 : r.roomIds.length > 1)))
  const own = rows.filter((r) => !shared.includes(r)), priced = own.filter((r) => r.usd !== undefined), silent = own.filter((r) => r.usd === undefined)
  const src = (r: (typeof rows)[number]): Source => { const at = roomId ?? r.roomIds[0]; return at === undefined ? { at: 'floor' } : r.panelId === undefined ? { at: 'room', roomId: at } : { at: 'screen', roomId: at, panelId: r.panelId } }
  const what = itemId !== undefined ? quoted((f.task(itemId) ?? { title: 'That task' }).title) : agentId !== undefined ? nameOf(agentId, f) : roomId !== undefined ? (f.rooms.find((r) => r.id === roomId)?.name ?? 'That room') : 'Everything here'
  const total = priced.reduce((n, r) => n + (r.usd as number), 0), partial = silent.length + shared.length + lost.length > 0
  const say: Claim[] = []
  // "At least less than a cent" says nothing.
  const least = partial && total >= 0.01
  if (priced.length > 0) say.push({ text: partial && !least ? `What was reported for ${what === 'Everything here' ? 'all this' : what} comes to ${money(total)}.` : `${what} has cost ${least ? 'at least ' : ''}${money(total)} so far.`, from: sources(priced.map(src), wide(q.about)) })
  if (silent.length > 0) say.push({ text: `${listed(silent.map((r) => r.name))} ${silent.length === 1 ? 'has' : 'have'} reported no cost, which is not the same as none.`, from: sources(silent.map(src), wide(q.about)) })
  if (shared.length > 0) say.push({ text: `${listed(shared.map((r) => r.name))} also worked on other things, so what ${shared.length === 1 ? 'it' : 'they'} cost is not counted.`, from: sources(shared.map(src), wide(q.about)) })
  if (lost.length > 0) say.push({ text: `${listed(lost.map(([id, room]) => f.agent(room, id).name))} had ${itemId === undefined ? 'work here' : 'it'} too, and no conversation here is recorded as doing it, so what that cost is not counted.`, from: sources(lost.map(([id, room]) => agentSource(f, room, id)), wide(q.about)) })
  const parts = priced.map((r) => ({ name: r.name, usd: r.usd as number, from: src(r) })).sort((a, b) => b.usd - a.usd)
  const more = parts.map((r) => claim(`${r.name}: ${money(r.usd)}`, r.from)).concat(silent.map((r) => claim(`${r.name}: no cost reported`, src(r))), shared.map((r) => claim(`${r.name}: ${r.usd === undefined ? 'no cost reported' : `${money(r.usd)} for everything it did`}`, src(r))))
  const card: Card = { kind: 'cost', id: `cost:${itemId ?? agentId ?? roomId ?? 'all'}`, title: what, line: priced.length === 0 ? 'No cost was reported.' : sentence(`${least ? 'At least ' : ''}${money(total)}, from ${count(priced.length, 'conversation')}`).replace(/^l/, 'L'), mark: 'idle', from: wideOr(q.about, f), ...(priced.length === 0 ? {} : { usd: total }), partial, parts, more }
  const byDay = q.period === 'all' ? undefined : { say: `What was spent ${daysOf(q, f).say} is not known: a conversation is priced as a whole, not by the day.`, tells: 'Your provider\'s own billing page shows it by day.' }
  if (rows.length === 0) return { say: [], cards: [], unknown: byDay ?? { say: `No conversation that worked on ${what === 'Everything here' ? 'anything here' : what} is still here to read a cost from.`, tells: 'Your provider\'s own billing page has it.' } }
  return { say, cards: [card], ...(byDay !== undefined ? { unknown: byDay } : priced.length === 0 ? { unknown: { say: `What ${what === 'Everything here' ? 'all this' : what} cost is not known.`, tells: 'Your provider\'s own billing page shows it.' } } : {}) }
}
const wideOr = (about: Subject, f: AnswerFacts): Source => {
  const p = about.itemId === undefined ? undefined : piecesOf(f, about)[0]
  if (p !== undefined) return proofOf(p)
  const room = about.agentId === undefined ? undefined : f.rooms.find((r) => r.team.some((s) => s.agentId === about.agentId))
  return room === undefined ? wide(about) : agentSource(f, room, about.agentId as AgentId)
}

/* ── Who is stuck, and what waits for me? ────────────────────────────────── */

interface Held { /** Undefined: it asked in the middle of its work, so it has stopped now. */ since?: number; text: string; from: Source; card: Card | undefined; itemId?: string; agentId?: AgentId; /** Each thing an agent asks. */ ids?: string[]; kind: 'decide' | 'stopped' | 'asks' | 'quiet' | 'halted' }

function heldIn(f: AnswerFacts, room: Room): Held[] {
  const ps = piecesOf(f, { roomId: room.id }).filter((p) => p.planned)
  const asks = new Map<AgentId, string>(), ids = new Map<AgentId, string[]>(), requests = new Map<AgentId, number>()
  const out: Held[] = []
  for (const w of f.waiting(room)) {
    if (w.kind === 'question' || w.kind === 'request') ids.set(w.agentId, [...ids.get(w.agentId) ?? [], w.kind === 'question' ? w.questionId : w.requestId])
    if (w.kind === 'question') asks.set(w.agentId, 'is asking you a question')
    else if (w.kind === 'request') {
      const n = (requests.get(w.agentId) ?? 0) + 1
      requests.set(w.agentId, n)
      if (n > 1 || !asks.has(w.agentId)) asks.set(w.agentId, `${asks.get(w.agentId)?.startsWith('is asking you') ? 'is asking you a question, and ' : ''}is asking whether it may go on${n > 1 ? `, about ${n} things` : ''}`)
    }
    else {
      const p = ps.find((x) => x.itemId === w.itemId)
      if (p === undefined) continue
      const bad = w.kind === 'decide' ? troublesNow(f, p)[0] : undefined
      out.push({ since: w.kind === 'blocked' ? blockedAt(p) : w.since, itemId: w.itemId, kind: w.kind === 'decide' ? 'decide' : 'stopped', from: bad?.from ?? proofOf(p), card: workCard(f, p), text: w.kind !== 'decide' ? `${quoted(p.task.title)} cannot go on: ${lower(brief(whenStopped(w.why, room.stopped !== undefined)))}` : `${quoted(p.task.title)} waits for your answer${bad === undefined ? '' : `, and ${bad.text}`}` })
    }
  }
  // Lent out, it is asking in the room it was lent to.
  for (const a of f.asking?.(room) ?? []) if (!asks.has(a) && !room.team.some((s) => s.agentId === a && s.lentTo !== undefined)) asks.set(a, 'needs you on its screen')
  for (const [agentId, does] of asks) out.unshift({ agentId, ids: ids.get(agentId) ?? [''], kind: 'asks', from: agentSource(f, room, agentId), card: agentCard(f, room, agentId), text: `${f.agent(room, agentId).name} ${does}` })
  if (room.stopped !== undefined) out.push({ since: room.stopped, kind: 'halted', from: { at: 'room', roomId: room.id }, card: roomCard(f, room, ps), text: `You stopped everybody in ${room.name}` })
  else for (const p of ps) {
    const a = p.state.agent
    if (a === undefined || asks.has(a) || out.some((h) => h.itemId === p.itemId)) continue
    const now = f.agent(room, a)
    if (!QUIET.includes(now.mark)) continue
    out.push({ since: p.state.since, itemId: p.itemId, agentId: a, kind: 'quiet', from: agentSource(f, room, a), card: agentCard(f, room, a), text: `${now.name} has ${quoted(p.task.title)} and is not at work on it now` })
  }
  return out
}
const QUIET: readonly AnswerMark[] = ['idle', 'fail']
/** M1233. What waits for a person now, each with keys of its own for as long as it is the same thing. */
export function waitsNow(f: AnswerFacts): Waits[] {
  return heldFor({ topic: 'waiting', about: {}, period: 'all', askedAt: f.now }, f).filter((h) => h.kind !== 'quiet' && h.kind !== 'halted')
    .map((h) => ({ keys: (h.ids ?? [h.since ?? '']).map((id) => `${h.kind}/${h.itemId ?? h.agentId ?? ''}/${id}`), text: sentence(h.text), from: h.from, ...(h.itemId === undefined ? {} : { itemId: h.itemId }) }))
}
/** `keys`: one for each thing it is, so a second question of the same agent is news and the first is not again. */
export interface Waits { keys: string[]; text: string; from: Source; itemId?: string }

/** A room that was stopped is shown by the first task somebody has there, or by whoever is in it. */
const roomCard = (f: AnswerFacts, room: Room, ps: readonly Piece[]): Card | undefined => {
  const open = ps.find((p) => p.state.agent !== undefined) ?? ps[0], seat = room.team[0]
  return open !== undefined ? workCard(f, open) : seat === undefined ? undefined : agentCard(f, room, seat.agentId)
}
const heldFor = (q: Question, f: AnswerFacts): Held[] => {
  const { roomId, itemId, agentId } = q.about
  const at = itemId === undefined ? undefined : piecesOf(f, q.about)[0]
  return readRooms(f).filter((r) => (at !== undefined ? r.id === at.room.id : roomId === undefined || r.id === roomId)).flatMap((r) => heldIn(f, r))
    .filter((h) => h.kind === 'halted' ? agentId === undefined || f.rooms.some((r) => r.id === roomOf(h) && r.team.some((s) => s.agentId === agentId && s.lentTo === undefined)) : (itemId === undefined || h.itemId === itemId || (h.agentId !== undefined && h.agentId === at?.state.agent)) && (agentId === undefined || h.agentId === agentId || (h.itemId !== undefined && piecesOf(f, { itemId: h.itemId }).some((p) => touched(p, agentId)))))
    .sort((a, b) => (a.since ?? -1) - (b.since ?? -1))
}
const roomOf = (h: Held): string | undefined => ('roomId' in h.from ? h.from.roomId : undefined)
const cardsOf = (held: readonly Held[]): Card[] => held.flatMap((h) => h.card ?? [])
function sayHeld(held: readonly Held[], about: Subject): Claim[] {
  const say = held.slice(0, CARDS).map((h) => claim(h.text, h.from, h.since))
  const rest = held.slice(CARDS)
  return rest.length === 0 ? say : [...say, { text: `${rest.length} more ${verb(rest.length)} like that.`, from: sources(rest.map((h) => h.from), wide(about)) }]
}

function stuck(q: Question, f: AnswerFacts): Part {
  const all = heldFor(q, f), held = all.filter((h) => h.kind !== 'decide'), yours = all.filter((h) => h.kind === 'decide')
  if (held.length > 0) return { say: sayHeld(held, q.about), cards: cardsOf(held) }
  // It left its room's plan, so it waits for nobody, and it still stands where it stopped.
  const left = q.about.itemId === undefined ? undefined : piecesOf(f, q.about)[0]
  if (left !== undefined && (left.state.blocked !== undefined || left.state.stuck)) return { say: troublesNow(f, left).slice(0, 2).map((t) => claim(t.text, t.from, t.at)), cards: [workCard(f, left)] }
  // Somebody is at it, or nobody has it, and it is still not right: "it is not stuck" would hide what went wrong with it.
  const bad = q.about.itemId === undefined && q.about.agentId === undefined ? undefined : piecesOf(f, q.about).filter((p) => q.about.agentId === undefined || p.state.agent === q.about.agentId).flatMap((p) => troublesNow(f, p).slice(0, 1).map((t) => ({ p, t })))[0]
  if (bad !== undefined && yours.length === 0) return { say: [bad.p.state.agent === undefined ? claim(bad.p.task.line, proofOf(bad.p)) : claim(`${f.agent(bad.p.room, bad.p.state.agent).name} ${['build', 'check'].includes(f.agent(bad.p.room, bad.p.state.agent).mark) ? 'is at work on' : 'has'} ${quoted(bad.p.task.title)} now`, agentSource(f, bad.p.room, bad.p.state.agent)), claim(bad.t.text, bad.t.from, bad.t.at)], cards: [...(bad.t.run === undefined ? [] : [runCard(bad.p, bad.t.run)]), workCard(f, bad.p)] }
  const say: Claim[] = [{ text: `${q.about.agentId !== undefined ? `${nameOf(q.about.agentId, f)} is not stuck` : q.about.itemId !== undefined ? 'It is not stuck' : `Nobody is stuck${within(q.about, f)}`}.`, from: proofs(piecesOf(f, q.about).filter(() => q.about.itemId !== undefined), q.about) }]
  if (yours.length > 0) say.push({ text: `${count(yours.length, 'task waits', 'tasks wait')} for your answer.`, from: sources(yours.map((h) => h.from), wide(q.about)) })
  return { say, cards: cardsOf(yours) }
}

function waiting(q: Question, f: AnswerFacts): Part {
  const held = heldFor(q, f).filter((h) => h.kind !== 'quiet' && h.kind !== 'halted')
  if (held.length === 0) return { say: [{ text: `Nothing${within(q.about, f)} is waiting for you.`, from: [wide(q.about)] }], cards: [] }
  // Each thing and not each agent, as the floor counts them: two requests of one agent are two. One agent alone says its own number.
  const n = held.reduce((sum, h) => sum + (h.ids?.length ?? 1), 0)
  const head: Claim[] = held.length < 2 ? [] : [{ text: `${n} things wait for you.`, from: sources(held.map((h) => h.from), wide(q.about)) }]
  return { say: [...head, ...sayHeld(held, q.about).slice(0, CARDS)], cards: cardsOf(held) }
}

/* ── Is it safe to accept? ───────────────────────────────────────────────── */

function safe(q: Question, f: AnswerFacts): Part {
  const all = piecesOf(f, q.about)
  const ready = all.filter((p) => p.planned && p.state.stage === 'deciding' && p.state.blocked === undefined && !p.state.stuck)
  const one = q.about.itemId !== undefined ? all[0] : ready.length === 1 ? ready[0] : undefined
  // "Is it merged yet?" is answered before anything else is.
  const was = q.only !== 'merged' || one === undefined ? undefined : piecesOf(f, q.about, true).filter((p) => p.itemId === one.itemId).flatMap((p) => p.events.filter((e) => e.kind === 'accepted').map((e) => ({ p, e }))).sort((a, b) => timeOf(b.e) - timeOf(a.e))[0]
  if (q.only === 'merged' && one !== undefined && one.state.stage !== 'accepted') return { say: was === undefined ? [claim(`${quoted(one.task.title)} is not merged`, proofOf(one)), claim(one.task.line, proofOf(one))]
    : [claim(`${quoted(one.task.title)} was merged ${ago(timeOf(was.e), f.now)} in ${was.p.room.name}`, proofOf(was.p), timeOf(was.e)), claim(`${one.room.id === was.p.room.id ? 'Now' : `In ${one.room.name} now`}: ${lower(one.task.line)}`, proofOf(one))], cards: [workCard(f, one)] }
  if (one !== undefined) return safeOne(f, one)
  if (ready.length === 0) return { say: [{ text: `Nothing${within(q.about, f)} is ready to accept.`, from: [wide(q.about)] }], cards: [] }
  const against = ready.map((p) => ({ p, no: whyNot(f, p) })), clear = against.filter((x) => x.no.length === 0).map((x) => x.p), not = against.filter((x) => x.no.length > 0).map((x) => x.p)
  const say: Claim[] = [{ text: `${ready.length} tasks wait for your answer.`, from: proofs(ready, q.about) }]
  if (clear.length > 0) say.push({ text: `Nothing recorded is against ${names(clear)}.`, from: proofs(clear, q.about) })
  if (not.length > 0) say.push({ text: `Something is missing for ${names(not)}.`, from: proofs(not, q.about) })
  return { say, cards: [...clear, ...not].map((p) => workCard(f, p)) }
}

/** Everything the record has against accepting it now, worst first. */
function whyNot(f: AnswerFacts, p: Piece): Claim[] {
  const ts = troublesNow(f, p), r = p.task.receipt
  const out: Claim[] = ts.map((t) => claim(t.text, t.from, t.at))
  if (p.state.stage !== 'deciding' && ts.length === 0) out.push(claim(p.task.line, proofOf(p)))
  if (!p.planned) out.push(claim(`It is not in the plan of ${p.room.name} any more`, { at: 'room', roomId: p.room.id }))
  // What the agents checked and what is in the folder now are two things until somebody compares them.
  const other = r?.change !== undefined && p.state.change !== undefined && !sameReviewIdentity(r.change, p.state.change)
  const missing = [...(other ? ['What is in its folder now is not what was checked'] : r?.verdict === 'working' ? ['An agent is still changing it'] : []), ...p.task.missing, ...(r === undefined ? ['Its folder has not been read, so its files and runs are not known here'] : r.unproven.filter((u) => u !== 'not reviewed' && !(ts.some((t) => t.run !== undefined || / failed/.test(t.text)) && /^\d+ checks? failed$/.test(u))).map((u) => u.charAt(0).toUpperCase() + u.slice(1)))]
  if (missing.length > 0) out.push({ text: `${missing.slice(0, 2).map(sentence).join(' ')}${missing.length > 2 ? ` ${missing.length - 2} more ${missing.length === 3 ? 'thing is' : 'things are'} missing.` : ''}`, from: [proofOf(p)] })
  return out
}

function safeOne(f: AnswerFacts, p: Piece): Part {
  const done = p.events[p.events.length - 1]
  if ((p.state.stage === 'accepted' || p.state.stage === 'dropped') && done !== undefined) {
    const bad = pastTrouble(f, p), open = p.state.stage === 'accepted' && bad !== undefined && since(p, bad).startsWith(', and it was merged with nothing')
    return { say: [told(f, p, done), ...(open ? [claim(`Nothing was recorded as done about this first: ${lower(bad.text)}`, bad.from, bad.at)] : [])], cards: [workCard(f, p)] }
  }
  const no = whyNot(f, p), t = troublesNow(f, p).find((x) => x.run !== undefined)
  const cards = [...(t?.run === undefined ? [] : [runCard(p, t.run)]), workCard(f, p)]
  const [first, ...rest] = no
  if (first !== undefined) return { say: [{ ...first, text: `Not yet. ${first.text}` }, ...rest].slice(0, 2), cards }
  const shown = p.events.filter((e) => (e.kind === 'held' || (e.kind === 'read' && e.clean)) && e.at <= p.state.since).slice(-2)
  // What was shown, and no more than that: whether it is right is the one thing no record can say.
  return { say: [claim(`Nothing recorded is against accepting ${quoted(p.task.title)}`, proofOf(p)), ...shown.map((e) => told(f, p, e))], cards }
}

const TOPICS: Record<Question['topic'], (q: Question, f: AnswerFacts) => Part> = { changed, failed, cost, stuck, waiting, safe }
