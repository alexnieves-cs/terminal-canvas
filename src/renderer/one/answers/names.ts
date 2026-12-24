import { namesIn, type Name } from '@shared/answers'
import type { PromptMark } from '@renderer/eight'
import type { OneEngine, Place } from '../contract'
import { namesNow } from './facts'

/**
 * M1232. The names in what is being typed, for the bar to tint, each with where it opens. A name two things share opens
 * the one in the room you are in, or none: the bar can say only one name, and it must be the right one.
 */
export type Named = PromptMark & { opens: { place: Place } | { file: string } }

const A = { work: 'a task', agent: 'an agent', room: 'a room', file: 'a file' } as const
/** Said of a tool far more often than of a file. */
const TOOL = /^(?:node|next|nuxt|vue|three|express|react|d3|p5|ember|alpine|chart|discord|electron)\.js$/i

export function namesTyped(engine: OneEngine, text: string, place: Place, folder: string | undefined): Named[] {
  const rooms = engine.rooms.get() ?? [], here = place.level === 'floor' ? undefined : place.roomId
  const seatOf = (n: Name): { roomId: string; panelId?: string } | undefined => {
    const all = rooms.flatMap((r) => r.team.filter((s) => s.agentId === n.id && s.lentTo === undefined).map((s) => ({ roomId: r.id, ...(s.panelId === undefined ? {} : { panelId: s.panelId }) })))
    return all.find((s) => s.roomId === here) ?? all[0]
  }
  const roomOf = (n: Name): string | undefined => (n.kind === 'room' ? n.id : n.kind === 'work' ? n.roomId : seatOf(n)?.roomId)
  const opens = (n: Name): Named['opens'] | undefined => {
    if (n.kind === 'file') return folder === undefined || TOOL.test(n.id) ? undefined : { file: n.id.startsWith('/') ? n.id : `${folder.replace(/\/+$/, '')}/${n.id.replace(/^\.\//, '')}` }
    const roomId = roomOf(n)
    if (roomId === undefined) return undefined
    if (n.kind === 'room') return { place: { level: 'room', roomId } }
    if (n.kind === 'work') return { place: { level: 'proof', roomId, itemId: n.id } }
    const seat = seatOf(n)
    return { place: seat?.panelId === undefined ? { level: 'room', roomId } : { level: 'screen', roomId, panelId: seat.panelId } }
  }
  return namesIn(text, namesNow(engine)).flatMap((f) => {
    const all = [f.name, ...f.also], mine = all.filter((n) => roomOf(n) === here), one = all.length === 1 ? f.name : mine.length === 1 ? mine[0] : undefined
    const to = one === undefined ? undefined : opens(one)
    return one === undefined || to === undefined ? [] : [{ from: f.from, to: f.to, kind: one.kind, label: `${one.text}, ${A[one.kind]}`, opens: to }]
  })
}
