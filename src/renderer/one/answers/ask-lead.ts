import { cardsFor, keep, readQuestion, type Read } from '@shared/answers'
import type { OneEngine, Place } from '../contract'
import { factsNow, hereOf, namesNow, readRuns, NO_RUNS, type Runs } from './facts'
import { answersOf } from './store'

/** M1232. Asking, from wherever it is asked: the bar, a chip, a kept answer, a voice. No React in here. */

/** The one meant, when two things have the name: the others are not asked about. */
export type Meant = { kind: string; id: string }
export function readHere(engine: OneEngine, place: Place, text: string, meant?: Meant): Read {
  const names = namesNow(engine), one = names.find((n) => n.kind === meant?.kind && n.id === meant.id)
  return readQuestion(text, one === undefined ? names : names.filter((n) => n === one || n.text.trim().toLowerCase() !== one.text.trim().toLowerCase()), hereOf(engine, place))
}

/** Main is asked what ran, and an answer does not wait for a disk that has gone to sleep. */
const SLOW_MS = 2500
export const runsSoon = (engine: OneEngine): Promise<Runs> => Promise.race([readRuns(engine).catch(() => NO_RUNS), new Promise<Runs>((done) => setTimeout(() => done(NO_RUNS), SLOW_MS))])

/** Opens the answer above the bar. `work`: it was no question, and nothing was opened. Resolves when there is something to read. */
export async function askLead(engine: OneEngine, place: Place, text: string, meant?: Meant): Promise<Read['kind']> {
  const read = readHere(engine, place, text, meant), store = answersOf(engine.workspaceId)
  if (read.kind === 'work') return 'work'
  const id = crypto.randomUUID(), here = hereOf(engine, place)
  const asked = { id, text: text.trim(), at: Date.now(), place, ...(here.roomId === undefined ? {} : { roomId: here.roomId }) }
  if (read.kind === 'known') store.open({ ...asked, kind: 'known', question: read.question })
  else if (read.kind === 'which') store.open({ ...asked, kind: 'which', name: read.text, names: read.names })
  else {
    store.open({ ...asked, kind: 'judge', state: 'asking' })
    try {
      const door = window.canvas.lead.answer as typeof window.canvas.lead.answer | undefined
      if (door === undefined) throw new Error('Nothing here can think a question over')
      const f = factsNow(engine, await runsSoon(engine))
      if (f === undefined) throw new Error('The rooms have not been read yet')
      const { cards, facts } = cardsFor(f, here, read.found)
      const r = await door({ question: asked.text, facts })
      if (r.costUsd !== undefined) store.paid(r.costUsd)
      store.answered(id, r.kind === 'judged' ? { state: 'said', judged: keep(r, cards, Date.now()) } : { state: 'refused', reason: r.reason })
    } catch (e) { store.answered(id, { state: 'refused', reason: e instanceof Error ? e.message : String(e) }) }
  }
  return read.kind
}
