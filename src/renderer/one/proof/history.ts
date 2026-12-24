import type { ReplayGit } from '@shared/replay'
import type { TranscriptTurn } from '@shared/transcript'

/**
 * M1211. EVERY FILE AT EVERY STEP, from two records that know different
 * things. Git has the files whole, and only where somebody committed. The
 * conversations have every edit, and never say what a command or a person did
 * to a file. So git's commits are the fixed points, the edits are played on
 * from each to the next, and git says whether they got there.
 *
 * NOTHING IS MADE UP. An edit that does not fit what the file held, and a file
 * that is not what the edits make of it at the next commit, are both a hole:
 * the file is unknown from there to the commit, which says that the record
 * does not have it, and the walk goes on from what git has.
 *
 * What is in here is NOT scrubbed, because half a scrubbed file matches no
 * edit. Whoever shows any of it puts it through `safe` (`steps.ts`) first.
 *
 * Pure. `scripts/verify-one-replay-history.cjs`.
 */

/** A file as it stood. `not`: why it cannot be shown. `null`: there was no such file. */
export type Stood = { text: string } | { not: Unknown } | null
export type Unknown =
  /** From an edit that did not fit until the next commit. */
  | 'lost'
  | 'binary' | 'large' | 'link' | 'unread'

/** One recorded change to a file: what was typed, against what was there. */
export interface Typed {
  at: number
  path: string
  how: { whole: string } | { pairs: ReadonlyArray<{ old: string; new: string; all: boolean }> } | { gone: true } | null
}

/** One moment at which a file changed. `typed`: the edit's place in the list it came in. */
interface Mark { at: number; order: number; to: { blob: string | null; /** The other branch, brought in. */ brought?: true } | { edit: number } }

interface Track {
  path: string
  marks: Mark[]
  /** By mark: from an edit that did not fit until the next thing that is known. */
  lost: boolean[]
}

/** What the record does not have: these files are not what the edits make of them. */
export interface Hole { at: number; order: number; paths: string[] }

export interface History {
  paths: readonly string[]
  /** `order`: a place in `moments`. */
  stood(path: string, order: number): Stood
  /** What the change is counted from at that moment: the other branch moves on, and is then brought in. */
  base(path: string, order: number): Stood
  /** Every moment there is something new, oldest first. */
  moments: readonly Moment[]
  holes: readonly Hole[]
}
export type Moment = { at: number; edit: number } | { at: number; commit: number }

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The hunks of a patch or a unified diff, by file: what each takes out and what it puts there, context on both sides. */
export function hunksOf(patch: string): Array<{ path: string; how: Typed['how'] }> {
  const files: Array<{ path: string; kind: 'add' | 'delete' | 'update'; hunks: Array<{ old: string[]; new: string[] }> }> = []
  let open = false
  const all = patch.split('\n')
  for (let i = 0; i < all.length; i++) {
    const l = all[i] as string
    const named = /^\*\*\* (Add|Delete|Update) File: (.+)$/.exec(l)
    if (named !== null) { files.push({ path: (named[2] as string).trim(), kind: (named[1] as string).toLowerCase() as 'add', hunks: [] }); open = named[1] === 'Add'; if (open) files.at(-1)?.hunks.push({ old: [], new: [] }); continue }
    if (l.startsWith('--- ') && all[i + 1]?.startsWith('+++ ') === true) {
      const name = (s: string): string => s.slice(4).replace(/\t.*$/, '').replace(/^[ab]\//, '')
      const was = name(l), is = name(all[i + 1] as string)
      files.push({ path: is === '/dev/null' ? was : is, kind: is === '/dev/null' ? 'delete' : was === '/dev/null' ? 'add' : 'update', hunks: [] })
      open = false
      i++
      continue
    }
    if (l.startsWith('*** ') || l.startsWith('diff ') || l.startsWith('index ')) { open = false; continue }
    if (l.startsWith('@@')) { files.at(-1)?.hunks.push({ old: [], new: [] }); open = true; continue }
    const h = files.at(-1)?.hunks.at(-1)
    if (!open || h === undefined || l.startsWith('\\')) continue
    if (l[0] === '-' ) h.old.push(l.slice(1))
    else if (l[0] === '+') h.new.push(l.slice(1))
    else if (l[0] === ' ' || (l === '' && i < all.length - 1)) { h.old.push(l.slice(1)); h.new.push(l.slice(1)) }
  }
  return files.map((f) => ({
    path: f.path,
    how: f.kind === 'delete' ? { gone: true as const }
      : f.kind === 'add' ? { whole: f.hunks.flatMap((h) => h.new).map((t) => `${t}\n`).join('') }
        // A hunk with nothing to find has no place: it is not guessed.
        : f.hunks.length === 0 || f.hunks.some((h) => h.old.length === 0) ? null
          : { pairs: f.hunks.map((h) => ({ old: h.old.join('\n'), new: h.new.join('\n'), all: false })) }
  }))
}

/** What one tool call typed, by file. An edit whose text the record does not hold is null: it changed the file, and nobody can say to what. */
export function typedBy(name: string, input: Record<string, unknown>, result: string): Array<{ path: string; how: Typed['how'] }> {
  const n = name.toLowerCase()
  if (n === 'edit' && Array.isArray(input.changes)) {
    const named = input.changes.filter(isRecord).flatMap((c) => str(c.path) ?? [])
    const said = hunksOf(result)
    return named.map((path) => ({ path, how: said.find((f) => f.path === path || path.endsWith(`/${f.path}`))?.how ?? null }))
  }
  if (n === 'apply_patch') return hunksOf(str(input.patch) ?? str(input.input) ?? '')
  const path = str(input.file_path) ?? str(input.notebook_path) ?? str(input.path)
  if (path === undefined) return []
  const pair = (e: Record<string, unknown>): { old: string; new: string; all: boolean } | null => {
    const old = str(e.old_string) ?? str(e.old_str), now = str(e.new_string) ?? str(e.new_str)
    return old === undefined || now === undefined ? null : { old, new: now, all: e.replace_all === true }
  }
  if (n === 'write' || n === 'write_file' || n === 'create') { const whole = str(input.content) ?? str(input.file_text); return [{ path, how: whole === undefined ? null : { whole } }] }
  if (n === 'multiedit' && Array.isArray(input.edits)) { const pairs = input.edits.map((e) => (isRecord(e) ? pair(e) : null)); return [{ path, how: pairs.some((p) => p === null) ? null : { pairs: pairs as Array<{ old: string; new: string; all: boolean }> } }] }
  if (n === 'edit' || n === 'edit_file' || n === 'str_replace') { const p = pair(input); return [{ path, how: p === null ? null : { pairs: [p] } }] }
  if (n === 'notebookedit') return [{ path, how: null }]
  return []
}

/** Every edit in a conversation that went through, from its RESULT: one that was denied or failed changed nothing. */
export function typedIn(turns: readonly TranscriptTurn[], from: number, to: number): Typed[] {
  const uses = new Map<string, { name: string; input: Record<string, unknown> }>()
  const out: Typed[] = []
  for (const turn of turns) {
    for (const b of turn.blocks) {
      if (b.type === 'tool_use') { uses.set(b.id, b); continue }
      if (b.type !== 'tool_result' || b.isError || turn.at <= from || turn.at > to) continue
      const use = uses.get(b.toolUseId)
      if (use !== undefined) for (const t of typedBy(use.name, use.input, b.content)) out.push({ at: turn.at, ...t })
    }
  }
  return out
}

/** One edit on a file as it stood, or null when it does not fit. */
export function apply(was: string | null, how: Typed['how']): { text: string } | { none: true } | null {
  if (how === null) return null
  if ('gone' in how) return was === null ? null : { none: true }
  if ('whole' in how) return { text: how.whole }
  // A tool that edits a file with Windows line ends is given and gives plain ones, and writes them back as they were.
  const windows = was !== null && was.includes('\r\n') && !how.pairs.some((p) => p.old.includes('\r\n'))
  let text = was === null ? null : windows ? was.replaceAll('\r\n', '\n') : was
  for (const p of how.pairs) {
    // An edit from nothing is how some tools make a file.
    if (p.old === '') { if (text === null || text === '') { text = p.new; continue } return null }
    if (text === null) return null
    const i = text.indexOf(p.old)
    if (i === -1) return null
    text = p.all ? text.replaceAll(p.old, () => p.new) : text.slice(0, i) + p.new + text.slice(i + p.old.length)
  }
  return text === null ? null : { text: windows ? text.replaceAll('\n', '\r\n') : text }
}

/** The same on a file that may not be known: only being typed whole, or taken away, makes one known again. */
function after(was: Stood, how: Typed['how']): Stood {
  if (was !== null && 'not' in was && (how === null || 'pairs' in how)) return { not: 'lost' }
  if (was !== null && 'not' in was) return how !== null && 'whole' in how ? { text: how.whole } : null
  const next = apply(was === null ? null : was.text, how)
  return next === null ? { not: 'lost' } : 'none' in next ? null : next
}

/** Playing a file starts again from a text kept every so many edits, so that any moment of a long history is near one. */
const KEEP = 40

export function historyOf(git: ReplayGit, typed: readonly Typed[], relative: (path: string) => string | null): History {
  // One order for both. A commit's time is a whole second, so it goes after everything typed in that second and the playing says where it belongs.
  const commitAt = (c: number): number => (git.commits[c] as ReplayGit['commits'][number]).at + 999
  const edits = typed.map((t, i) => ({ ...t, i, rel: relative(t.path) })).filter((t) => t.rel !== null).sort((a, b) => a.at - b.at || a.i - b.i)
  const moments: Moment[] = []
  {
    let c = 0
    // Commits are in git's own order whatever their clocks say.
    for (const e of edits) {
      while (c < git.commits.length && commitAt(c) < e.at) moments.push({ at: commitAt(c), commit: c++ })
      moments.push({ at: e.at, edit: e.i })
    }
    while (c < git.commits.length) moments.push({ at: commitAt(c), commit: c++ })
  }

  const text = (blob: string | null): Stood => {
    if (blob === null) return null
    const b = git.blobs[blob]
    return b === undefined ? { not: 'unread' } : b
  }
  const tracks = new Map<string, Track>()
  const track = (path: string): Track => {
    let t = tracks.get(path)
    if (t === undefined) tracks.set(path, t = { path, marks: [{ at: -Infinity, order: -1, to: { blob: git.files[path] ?? null } }], lost: [] })
    return t
  }
  for (const path of Object.keys(git.files)) track(path)
  moments.forEach((m, order) => {
    if ('edit' in m) { track(relative((typed[m.edit] as Typed).path) as string).marks.push({ at: m.at, order, to: { edit: m.edit } }); return }
    const commit = git.commits[m.commit] as ReplayGit['commits'][number]
    // A commit vouches for every file it holds, the ones it did not write as well.
    for (const [path, t] of tracks) {
      const last = lastBlob(t)
      const now = path in commit.files ? commit.files[path] as string | null : last
      if (path in commit.files || 'edit' in (t.marks.at(-1) as Mark).to) t.marks.push({ at: m.at, order, to: { blob: now, ...(commit.base === undefined ? {} : { brought: true as const }) } })
    }
  })

  const kept = new Map<string, Map<number, Stood>>()
  const holes = new Map<number, Set<string>>()
  for (const t of tracks.values()) {
    const saved = new Map<number, Stood>()
    kept.set(t.path, saved)
    settle(t, saved)
  }

  /** Plays one file through, and marks what cannot be known. */
  function settle(t: Track, saved: Map<number, Stood>): void {
    let was: Stood = null, since = 0, brokeAt = -1, played = 0
    for (let i = 0; i < t.marks.length; i++) {
      const m = t.marks[i] as Mark
      if ('blob' in m.to) {
        const said = text(m.to.blob)
        if (i > 0 && !same(was, said)) {
          // Typed in the same second as the commit, and after it: git has the file before those.
          const late = laterThan(t, i, said)
          if (late !== null) {
            const [moved] = t.marks.splice(i, 1)
            const next = t.marks[late] as Mark
            t.marks.splice(late, 0, { ...(moved as Mark), at: next.at, order: next.order - 0.5 })
            // Again from the last thing git vouched for.
            for (const k of saved.keys()) if (k > since) saved.delete(k)
            i = since; was = vouched(t, since); brokeAt = -1; played = 0
            continue
          }
          // What the other branch brought in is no hole: git did that, and says so.
          if (m.to.brought !== true) {
            const set = holes.get(m.order) ?? new Set<string>()
            set.add(t.path)
            holes.set(m.order, set)
          }
        }
        // What came between is only lost from where it stopped fitting.
        if (brokeAt !== -1) for (let k = brokeAt; k < i; k++) t.lost[k] = true
        was = said; since = i; brokeAt = -1; played = 0
        t.lost[i] = false
        continue
      }
      t.lost[i] = false
      if (brokeAt !== -1) {
        // The whole file typed again is known again, whatever happened before it.
        const how = (typed[m.to.edit] as Typed).how
        if (how === null || 'pairs' in how) continue
        for (let k = brokeAt; k < i; k++) t.lost[k] = true
        brokeAt = -1
      }
      was = after(was, (typed[m.to.edit] as Typed).how)
      if (was !== null && 'not' in was) { brokeAt = i; continue }
      if (++played % KEEP === 0) saved.set(i, was)
    }
    if (brokeAt !== -1) for (let k = brokeAt; k < t.marks.length; k++) t.lost[k] = true
  }

  function vouched(t: Track, i: number): Stood { const { to } = t.marks[i] as Mark; return 'blob' in to ? text(to.blob) : null }

  /** The place after which everything back to `since` was typed too late for this commit, when that is what the difference is. */
  function laterThan(t: Track, i: number, said: Stood): number | null {
    const second = Math.floor(((t.marks[i] as Mark).at) / 1000)
    let first = i
    while (first > 0 && 'edit' in (t.marks[first - 1] as Mark).to && Math.floor((t.marks[first - 1] as Mark).at / 1000) === second) first--
    for (let k = first; k < i; k++) if (same(play(t, k - 1), said)) return k
    return null
  }

  function play(t: Track, i: number): Stood {
    let k = i
    while (k > 0 && 'edit' in (t.marks[k] as Mark).to && kept.get(t.path)?.has(k) !== true) k--
    const at = t.marks[k] as Mark
    let was = 'blob' in at.to ? text(at.to.blob) : kept.get(t.path)?.get(k) ?? null
    for (k++; k <= i; k++) was = after(was, (typed[((t.marks[k] as Mark).to as { edit: number }).edit] as Typed).how)
    return was
  }

  const markAt = (t: Track, order: number): number => {
    let lo = 0, hi = t.marks.length - 1
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if ((t.marks[mid] as Mark).order <= order) lo = mid; else hi = mid - 1 }
    return lo
  }
  const bases = git.commits.flatMap((c, i) => (c.base === undefined ? [] : [{ order: moments.findIndex((m) => 'commit' in m && m.commit === i), base: c.base }]))
  let last: { path: string; i: number; was: Stood } | null = null
  return {
    paths: [...tracks.keys()].sort(),
    moments,
    holes: [...holes].sort((a, b) => a[0] - b[0]).map(([order, paths]) => ({ at: (moments[Math.ceil(order)] as Moment).at, order: Math.ceil(order), paths: [...paths].sort() })),
    stood(path, order) {
      const t = tracks.get(path)
      if (t === undefined) return null
      const i = markAt(t, order)
      if (t.lost[i] === true) return { not: 'lost' }
      if (last?.path === path && last.i === i) return last.was
      last = { path, i, was: play(t, i) }
      return last.was
    },
    base(path, order) { return text((bases.filter((b) => b.order <= order).at(-1)?.base ?? git.files)[path] ?? null) }
  }
}

const lastBlob = (t: Track): string | null => { for (let i = t.marks.length - 1; i >= 0; i--) { const to = (t.marks[i] as Mark).to; if ('blob' in to) return to.blob } return null }
const same = (a: Stood, b: Stood): boolean => a === null || b === null ? a === b : 'text' in a ? 'text' in b && a.text === b.text : 'not' in b && a.not === b.not && a.not !== 'lost'
