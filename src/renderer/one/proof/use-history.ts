import { useEffect, useMemo, useRef, useState } from 'react'
import type { HandoverEvent } from '@shared/rooms'
import type { TranscriptTurn } from '@shared/transcript'
import { underFolder, type ReplayGitResult } from '@shared/replay'
import { BROWSED_MAX, browsedOf, browserRun, cutShort, type Browsed } from './browse'
import { historyOf, type History } from './history'
import { ordersOf } from './stops'
import { browses, goes, typedOf, walkOf, walkPanels, withHoles, writingNow, type Step } from './steps'

/** 'unread' is a read that failed, which says nothing about whether the conversation was kept. */
type Turns = ReadonlyMap<string, readonly TranscriptTurn[] | 'unread'>

export interface Made {
  steps: readonly Step[]
  /** For each step, the moment of the history it stands at. */
  orders: readonly number[]
  /** Null: git does not have it, and `why` says so. The recorded edits are shown on their own then. */
  history: History | null
  why: string | null
  /** The way there was made one commit when it landed, so only its end is certain. */
  squashed: boolean
  /** So many new files lie in the folder and are not listed. */
  more: number
  relative: (path: string) => string | null
  /** What became of a conversation that holds nothing. */
  lost: (panelId: string) => 'gone' | 'unread'
  /** What is missing of what was done in a browser: the oldest of it, or all of it. */
  unbrowsed: 'cut' | 'unread' | null
}

export interface Work {
  itemId: string
  events: readonly HandoverEvent[]
  /** The folder it was made in, gone or not. */
  root: string | undefined
  /** The commit it is counted from. */
  base: string | undefined
  /** The merge that accepted it. */
  merged: string | undefined
}

interface Pages { by: ReadonlyMap<string, readonly Browsed[]>; missing: Made['unbrowsed'] }
const NO_PAGES: Pages = { by: new Map(), missing: null }
/** What each of them did in its browser. Only the newest are read, so the rest is said to be missing when this work is older than they go. */
async function readPages(panels: readonly string[], itemId: string, began: number): Promise<Pages> {
  const door = window.canvas.ledger?.timeline
  if (typeof door !== 'function') return NO_PAGES
  try {
    const reads = await Promise.all(panels.map(async (id) => [id, await door({ runId: browserRun(id) }, BROWSED_MAX)] as const))
    return { by: new Map(reads.map(([id, r]) => [id, browsedOf(r, id, itemId)])), missing: reads.some(([, r]) => cutShort(r, began)) ? 'cut' : null }
  } catch { return { by: new Map(), missing: 'unread' } }
}

const plain = (path: string): string | null => path

/** M1212. The conversations of everybody who had it and what git has of it, put together. Null until both are read. Read again whenever the room records something, and until that is read it is what it was. */
export function useHistory({ itemId, events, root, base, merged }: Work): Made | null {
  // The other branch moves on, and what was read last is counted from where it was then.
  const from = events.flatMap((e) => ('change' in e && e.change !== undefined ? [e.change.base] : [])).at(-1)
  const panels = useMemo(() => walkPanels(events), [events])
  const [turns, setTurns] = useState<Turns | null>(null), asked = useRef(0)
  const key = `${itemId}\n${events.length}\n${panels.join('\n')}`
  const [pages, setPages] = useState<Pages>(NO_PAGES)
  useEffect(() => {
    let live = true
    const began = Date.now()
    const talks = Promise.all(panels.map(async (id): Promise<[string, readonly TranscriptTurn[] | 'unread']> => {
      try { return [id, (await window.canvas.agentSession.transcript(id)).turns] } catch { return [id, 'unread'] }
    }))
    void Promise.all([talks, readPages(panels, itemId, events[0]?.at ?? 0)]).then(([read, pages]) => { if (live) { asked.current = began; setPages(pages); setTurns(new Map(read)) } })
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const told = useMemo(() => {
    if (turns === null) return null
    const now = Date.now(), turnsOf = (id: string): readonly TranscriptTurn[] | null => { const t = turns.get(id); return t === undefined || t === 'unread' ? null : t }
    const steps = walkOf(events, turnsOf, now, (id) => pages.by.get(id) ?? []), gos = goes(events, now)
    // The record is cut for everybody at once. Somebody who never used a browser has nothing missing.
    const browsed = steps.some((s) => s.kind === 'browse') || [...turns.values()].some((t) => t !== 'unread' && browses(t))
    // With a conversation gone too, nobody can tell.
    const unsure = pages.missing === 'unread' && panels.some((p) => { const t = turns.get(p); return t === undefined || t === 'unread' || t.length === 0 })
    return { steps, unbrowsed: browsed || unsure ? pages.missing : null, typed: typedOf(steps).typed, gos, writing: writingNow(gos, now, turnsOf) }
  }, [events, turns, pages, panels])

  const [git, setGit] = useState<{ of: unknown; is: ReplayGitResult } | null>(null)
  useEffect(() => {
    if (told === null) return undefined
    let live = true
    const say = (is: ReplayGitResult): void => { if (live) setGit({ of: told, is }) }
    const door = window.canvas.lane?.history
    if (base === undefined) say({ kind: 'gone', reason: 'Nothing has been handed over yet, so there is no version of the files to start from.' })
    else if (typeof door !== 'function') say({ kind: 'gone', reason: 'This build cannot read it.' })
    else door({ base, read: asked.current, ...(from === undefined ? {} : { from }), edited: [...new Set(told.typed.map((t) => t.path))], ...(root === undefined || root === '' ? {} : { lane: root }), ...(merged === undefined || merged === '' ? {} : { merged }) }).then(say, (e: unknown) => say({ kind: 'gone', reason: e instanceof Error ? e.message : 'It could not be read.' }))
    return () => { live = false }
  }, [told, base, from, root, merged])

  const made = useMemo((): Made | null => {
    if (told === null || turns === null || git === null || git.of !== told) return null
    const lost = (id: string): 'gone' | 'unread' => (turns.get(id) === 'unread' ? 'unread' : 'gone')
    if (git.is.kind === 'gone') return { steps: told.steps, orders: told.steps.map(() => -1), history: null, why: git.is.reason, squashed: false, more: 0, relative: plain, lost, unbrowsed: told.unbrowsed }
    const { folders } = git.is, relative = (path: string): string | null => underFolder(path, folders)
    const writing = told.writing.flatMap((p) => relative(p) ?? []), end = git.is.commits.at(-1)
    const read = writing.length === 0 || end?.now !== true ? git.is : { ...git.is, commits: [...git.is.commits.slice(0, -1), { ...end, later: [...end.later ?? [], ...writing] }] }
    const history = historyOf(read, told.typed, relative), steps = withHoles(told.steps, history.holes, told.gos, (id) => { const t = turns.get(id); return t === undefined || t === 'unread' || t.length === 0 })
    return { steps, orders: ordersOf(steps, history), history, why: null, squashed: git.is.squashed, more: end?.more ?? 0, relative, lost, unbrowsed: told.unbrowsed }
  }, [told, turns, git])
  // A room records something every few seconds. The player stays where you have it while that is read.
  const before = useRef<Made | null>(null)
  useEffect(() => { if (made !== null) before.current = made }, [made])
  return made ?? before.current
}
