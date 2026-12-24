import { answer, judgedAnswer, type Answer, type Card } from '@shared/answers'
import type { OneEngine, Place } from '../contract'
import { deskFor } from '../lead/desk-for'
import { folderOf } from '../lead/desk'
import { askLead, runsSoon } from './ask-lead'
import { factsNow } from './facts'
import { answersOf } from './store'

/**
 * M1232. The lead, spoken to without a prompt bar: a voice, a phone. What it
 * says is what the bar would show, and the answer opens there as well, so what
 * was only heard can be checked.
 */
export type Said =
  | { kind: 'work'; roomId: string }
  /** `said` is whole sentences, to be read aloud. */
  | { kind: 'answer'; said: string; cards: readonly Card[] }
  | { kind: 'refused'; reason: string }

export const aloud = (a: Answer): string => [...a.say.map((c) => c.text), ...(a.unknown === undefined ? [] : [a.unknown.say, a.unknown.tells])].join(' ')

export async function sayToLead(engine: OneEngine, { text, roomId }: { text: string; roomId?: string }): Promise<Said> {
  const words = text.trim(), rooms = engine.rooms.get()
  if (words === '') return { kind: 'refused', reason: 'Nothing was said' }
  if (rooms === null) return { kind: 'refused', reason: 'The rooms have not been read yet' }
  const place: Place = roomId === undefined ? { level: 'floor' } : { level: 'room', roomId }, store = answersOf(engine.workspaceId)
  const kind = await askLead(engine, place, words)
  if (kind === 'work') {
    const desk = deskFor(engine), room = rooms.find((r) => r.id === roomId), state = desk.get()
    if (roomId !== undefined && room === undefined) return { kind: 'refused', reason: 'That room is closed' }
    const folder = room === undefined ? state.folder : state.folders[room.id] ?? folderOf(room, engine.teammates ?? [])
    if (folder === undefined) return { kind: 'refused', reason: 'I do not know which repository to work in. Choose it in the prompt bar first' }
    const r = await desk.ask({ goal: words, folder, files: [], ...(roomId === undefined ? { rule: 'ask' as const } : { roomId }) })
    return r.ok ? { kind: 'work', roomId: r.value.roomId } : { kind: 'refused', reason: r.reason }
  }
  const open = store.get().open
  if (open === undefined || open.text !== words) return { kind: 'refused', reason: 'Another question was asked first' }
  if (open.kind === 'which') return { kind: 'refused', reason: `Two things are called ${open.name}. Say which one` }
  if (open.kind === 'judge' && open.state !== 'said') return { kind: 'refused', reason: open.state === 'refused' ? open.reason : 'It is still being thought over' }
  const f = factsNow(engine, await runsSoon(engine))
  if (f === undefined) return { kind: 'refused', reason: 'The rooms have not been read yet' }
  const a = open.kind === 'known' ? answer(open.question, f) : judgedAnswer(open.judged, f)
  return { kind: 'answer', said: aloud(a), cards: a.cards }
}
