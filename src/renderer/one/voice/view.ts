import type { Card } from '@shared/answers'
import { askId, readId, workId, type DecideItem } from '@shared/decide'
import type { QuickPlan, QuickPlace, QuickTold, QuickView, QuickWait } from '@shared/voice'
import { handoverOpen, handoverState, type Room, type WaitingItem } from '@shared/rooms'
import type { DeskState, Draft } from '../lead/desk'
import { UNKNOWN_AGENT, waitingLine, type FloorLine, type FloorRoom, type Outside } from '../floor/facts'
import { placeOf as placeOfSource } from '../answers/words'
import { folderName, sentence } from '../lead/words'

/** M1260. What the menu bar panel shows, out of what the floor and the lead's desk already know. No React: `verify:one-voice` reads every sentence. */

/** Would closing the window stop something? A plan nobody has read is lost to nobody, but it is what the person is waiting for. */
export function goesOn(rooms: readonly Room[] | null, drafts: readonly Draft[]): boolean {
  if (rooms === null) return false
  return rooms.some((r) => {
    if (r.stopped !== undefined || r.reviewed === false) return false
    return drafts.some((d) => d.roomId === r.id && d.state !== 'stopped') || r.plan.some((w) => handoverOpen(handoverState(r.handovers.find((h) => h.itemId === w.itemId))))
  })
}

/** Changes whenever what is read in the panel does. FNV-1a: it tells two versions apart, and guards nothing. */
export function versionOf(d: Draft): string {
  let h = 2166136261
  for (const c of JSON.stringify([d.id, d.plan, d.wait])) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619)
  return (h >>> 0).toString(36)
}

export function planOf(d: Draft): QuickPlan | undefined {
  if (d.plan === undefined) return undefined
  const bare = d.plan.tasks.filter((t) => t.checks.length === 0).length
  const not = d.starting ? 'It is starting' : d.problem ?? (bare === 0 ? undefined : `${bare === 1 ? 'One task has' : `${bare} tasks have`} no check yet, and nothing starts without one. Add it in the app`)
  return { draftId: d.id, why: d.plan.why, tasks: d.plan.tasks.map((t) => ({ title: t.title, checks: [...t.checks] })), version: versionOf(d), ...(not === undefined ? {} : { not }) }
}

const text = (l: FloorLine): string => { const s = l.who === undefined ? l.text : `${l.who} ${l.text}`; return s.charAt(0).toUpperCase() + s.slice(1) }

function placeOf(item: WaitingItem, room: FloorRoom): QuickPlace {
  if (item.kind === 'decide') return { level: 'proof', roomId: room.id, itemId: item.itemId }
  const panelId = 'agentId' in item ? room.agents.find((a) => a.id === item.agentId)?.panelId : undefined
  return panelId === undefined ? { level: 'room', roomId: room.id } : { level: 'screen', roomId: room.id, panelId }
}

export interface Known {
  floor: FloorRoom[] | null
  outside: Outside
  desk: DeskState
  titleOf: (itemId: string) => string | undefined
  folder?: string
  /** What the door for answers from outside the window lists. */
  items: readonly DecideItem[]
  theme: 'light' | 'dark'
  contrast: boolean
}

/** M1261. An answer of the lead's, with each card as a way to the thing itself. What a run printed has no place of its own, so its card goes to the proof it is on. */
export const toldOf = (asked: string, said: string, cards: readonly Card[]): QuickTold => ({
  asked: asked.trim(), said, cards: cards.map((c) => ({ id: c.id, title: c.title, line: c.line, mark: c.mark, place: placeOfSource(c.from) ?? (c.kind === 'run' || c.kind === 'work' ? { level: 'proof' as const, roomId: c.roomId, itemId: c.itemId } : { level: 'floor' as const }) }))
})

/** Only work and requests: the door lists the rest, and answers none of it. */
function doorOf(items: readonly DecideItem[]): { has: (id: string) => { decide?: string }; asked: (panelId: string | undefined) => { decide?: string } } {
  const open = items.filter((i) => i.kind === 'work' || i.kind === 'request')
  const give = (i: DecideItem | undefined): { decide?: string } => (i === undefined ? {} : { decide: i.id })
  return {
    has: (id) => give(open.find((i) => i.id === id)),
    asked: (panelId) => give(open.find((i) => { const at = readId(i.id); return at !== null && 'panelId' in at && at.panelId === panelId }))
  }
}

export function quickView(k: Known): QuickView {
  const shown = { theme: k.theme, contrast: k.contrast, ...(k.folder === undefined ? {} : { folder: { path: k.folder, name: folderName(k.folder) } }) }
  if (k.floor === null) return { ...shown, rooms: null, waits: [] }
  const waits: QuickWait[] = [], door = doorOf(k.items)
  for (const room of k.floor) {
    const here: QuickPlace = { level: 'room', roomId: room.id }
    for (const d of k.desk.drafts.filter((x) => x.roomId === room.id && x.state !== 'thinking')) {
      const plan = planOf(d)
      waits.push({ id: `plan/${d.id}`, room: room.name, place: here, line: plan === undefined ? `There is no plan yet. ${sentence(d.problem ?? 'It stopped')}` : 'The plan is ready to read', ...(plan === undefined ? {} : { plan }) })
    }
    const name = (id: string): string => room.agents.find((a) => a.id === id)?.name ?? UNKNOWN_AGENT
    const answered = (w: WaitingItem): { decide?: string } => {
      if (w.kind === 'decide') return door.has(workId(w.itemId))
      const panelId = w.kind === 'request' ? room.agents.find((a) => a.id === w.agentId)?.panelId : undefined
      return w.kind === 'request' && panelId !== undefined ? door.has(askId(panelId, w.requestId)) : {}
    }
    for (const w of room.waiting) waits.push({ ...answered(w), id: `${room.id}/${w.kind}/${'itemId' in w ? w.itemId : ''}/${'agentId' in w ? w.agentId : ''}${w.kind === 'request' ? `/${w.requestId}` : ''}`, room: room.name, line: text(waitingLine(w, name, k.titleOf)), place: placeOf(w, room) })
    for (const a of room.asking) waits.push({ ...door.asked(a.panelId), id: `${room.id}/asking/${a.id}`, room: room.name, line: text({ who: a.name, text: a.word }), place: a.panelId === undefined ? here : { level: 'screen', roomId: room.id, panelId: a.panelId } })
    for (const a of k.desk.asks.filter((x) => x.roomId === room.id && !room.waiting.some((w) => 'itemId' in w && w.itemId === x.itemId))) waits.push({ id: `${room.id}/lead/${a.kind}/${a.itemId}`, room: room.name, line: sentence(a.say), place: here })
  }
  if (k.outside.needs.length > 0) waits.push({ id: 'outside', room: 'The current app', line: `${k.outside.needs.join(', ')} ${k.outside.needs.length === 1 ? 'needs' : 'need'} you, outside any room`, place: { level: 'floor' } })
  return {
    ...shown, waits,
    rooms: k.floor.map((r) => {
      const waiting = waits.some((w) => w.place.level !== 'floor' && w.place.roomId === r.id)
      const thinking = k.desk.drafts.some((d) => d.roomId === r.id && d.state === 'thinking')
      const working = thinking || r.agents.some((a) => a.lentTo === undefined && (a.mark === 'build' || a.mark === 'check'))
      // What waits is said by itself, in full.
      return { id: r.id, name: r.name, waits: waiting, working, line: thinking ? 'I am reading the project and writing a plan' : waiting ? 'The rest goes on' : text(r.line) }
    })
  }
}
