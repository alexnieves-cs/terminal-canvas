import { useSyncExternalStore } from 'react'
import { commandName, type Kept, type Name, type Question } from '@shared/answers'
import type { Place } from '../contract'

/**
 * M1232. The question that is open above the bar, and the ones a person kept in
 * their rooms. One for each workspace and outside React, as `unsent.ts` is: an
 * answer still on its way belongs to the workspace it was asked in.
 *
 * What is kept is the QUESTION, never the answer: it is made again from the
 * record each time it is drawn, so it cannot go stale. Only what a planner wrote
 * is kept as written, with the time it was written.
 */
export type Asked = { id: string; text: string; at: number; /** Where it was asked, which is what "this" was. */ place: Place; roomId?: string } & (
  | { kind: 'known'; question: Question }
  | { kind: 'which'; name: string; names: readonly Name[] }
  | { kind: 'judge'; state: 'asking' }
  | { kind: 'judge'; state: 'refused'; reason: string }
  | { kind: 'judge'; state: 'said'; judged: Kept })
export interface KeptAnswer { id: string; roomId: string; text: string; at: number; question?: Question; judged?: Kept }
export interface Answers { open?: Asked; /** Put aside while you look at one of its sources. */ aside: boolean; kept: readonly KeptAnswer[]; /** What questions to the planner have cost. */ spent: number; /** What the lead has told you of without being asked. */ told: readonly string[] }

export interface AnswerStore {
  get(): Answers
  subscribe(fn: () => void): () => void
  open(a: Asked | undefined): void
  aside(on: boolean): void
  /** Only while it is still the one that is open: a later question has replaced it. */
  answered(id: string, a: { state: 'said'; judged: Kept } | { state: 'refused'; reason: string }): void
  keep(roomId: string): void
  drop(id: string): void
  paid(usd: number): void
  /** `still`: the keys of what waits now, so one that can come back is forgotten when it goes. */
  tell(keys: readonly string[], still?: { forget: (key: string) => boolean }): void
  /** Goes to a place. The bar sets it, because it is always there: the plan column is given no way to travel. */
  travel: { go?: (place: Place) => void }
}

export const KEPT_MAX = 40
const TOLD_MAX = 300
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const TOPICS = ['changed', 'failed', 'cost', 'stuck', 'waiting', 'safe'], PERIODS = ['day', 'yesterday', 'since', 'week', 'all']
/** What a source has to hold to be opened. */
const HOLDS: Record<string, readonly string[]> = { proof: ['roomId', 'itemId'], output: ['outputId', 'command'], screen: ['roomId', 'panelId'], room: ['roomId'], floor: [] }
const isSource = (f: unknown): boolean => isRecord(f) && typeof f.at === 'string' && Object.hasOwn(HOLDS, f.at) && (HOLDS[f.at] ?? []).every((k) => typeof f[k] === 'string')
/** What a run was called, and not its whole command: a password can stand in one, and this is written to the disk. */
const nameOnly = (k: Kept): Kept => ({ ...k, say: k.say.map((s) => ({ ...s, from: s.from.map((f) => (f.at === 'output' ? { ...f, command: commandName(f.command) } : f)) as unknown as typeof s.from })) })
const isQuestion = (q: unknown): q is Question => isRecord(q) && TOPICS.includes(q.topic as string) && PERIODS.includes(q.period as string) && typeof q.askedAt === 'number' && isRecord(q.about) && ['roomId', 'itemId', 'agentId'].every((k) => { const v = (q.about as Record<string, unknown>)[k]; return v === undefined || typeof v === 'string' })
const isKept = (k: unknown): k is Kept => isRecord(k) && typeof k.at === 'number' && (k.missing === undefined || typeof k.missing === 'string') && Array.isArray(k.say) &&
  k.say.every((s) => isRecord(s) && typeof s.text === 'string' && Array.isArray(s.cards) && s.cards.every((c) => typeof c === 'string') && Array.isArray(s.from) && s.from.length > 0 && s.from.every(isSource))

/** What was stored, piece by piece. One that cannot be read costs itself. */
export function readStored(text: string | null): Answers {
  let v: unknown
  try { v = JSON.parse(text ?? '') } catch { v = undefined }
  if (!isRecord(v)) return { kept: [], spent: 0, told: [], aside: false }
  const kept = (Array.isArray(v.kept) ? v.kept : []).filter((k): k is KeptAnswer => isRecord(k) && ['id', 'roomId', 'text'].every((x) => typeof k[x] === 'string') && typeof k.at === 'number' && (isQuestion(k.question) || isKept(k.judged)))
  return { aside: false, kept: kept.slice(-KEPT_MAX), spent: typeof v.spent === 'number' && v.spent > 0 && Number.isFinite(v.spent) ? v.spent : 0, told: (Array.isArray(v.told) ? v.told : []).filter((k): k is string => typeof k === 'string').slice(-TOLD_MAX) }
}

export function createAnswers(store: { read(): string | null; write(text: string): void }): AnswerStore {
  let now = readStored(store.read())
  const listeners = new Set<() => void>()
  const set = (p: Partial<Answers>, save = false): void => {
    now = { ...now, ...p }
    if (save) try { store.write(JSON.stringify({ kept: now.kept, spent: now.spent, told: now.told })) } catch { /* A full disk loses what is kept after a restart, never the answer on the screen. */ }
    for (const fn of [...listeners]) fn()
  }
  return {
    get: () => now,
    subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    open: (open) => set({ open, aside: false }),
    aside: (aside) => set({ aside }),
    answered: (id, a) => { if (now.open?.id === id && now.open.kind === 'judge') { const { text, at, place, roomId } = now.open; set({ open: { id, text, at, place, ...(roomId === undefined ? {} : { roomId }), kind: 'judge', ...a } }) } },
    keep(roomId) {
      const o = now.open
      if (o === undefined || now.kept.some((k) => k.id === o.id && k.roomId === roomId)) return
      const what = o.kind === 'known' ? { question: o.question } : o.kind === 'judge' && o.state === 'said' ? { judged: nameOnly(o.judged) } : undefined
      if (what !== undefined) set({ kept: [...now.kept, { id: o.id, roomId, text: o.text, at: o.at, ...what }].slice(-KEPT_MAX) }, true)
    },
    drop: (id) => set({ kept: now.kept.filter((k) => k.id !== id) }, true),
    travel: {},
    tell(keys, still) {
      const kept = now.told.filter((k) => !keys.includes(k) && still?.forget(k) !== true), told = [...kept, ...keys].slice(-TOLD_MAX)
      if (keys.length > 0 || told.length !== now.told.length) set({ told }, true)
    },
    paid: (usd) => { if (usd > 0) set({ spent: now.spent + usd }, true) }
  }
}

const all = new Map<string, AnswerStore>()
export function answersOf(workspaceId: string): AnswerStore {
  let had = all.get(workspaceId)
  const key = `tc-answers:${workspaceId}`
  if (had === undefined) all.set(workspaceId, had = createAnswers({ read: () => localStorage.getItem(key), write: (t) => localStorage.setItem(key, t) }))
  return had
}
export const useAnswers = (s: AnswerStore): Answers => useSyncExternalStore(s.subscribe, s.get)
