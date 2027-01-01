import type { ReplayGit } from '@shared/replay'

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
 * does not have it, and the walk goes on from what git has. The edits before
 * it that did fit are in doubt: nobody recorded when the other change came.
 *
 * What git cannot show either is a file that a command changed and changed
 * back between two commits.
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
  /** Git was told not to keep it, so it is only known where it was typed whole. */
  | 'apart'
  | 'binary' | 'large' | 'link' | 'unread'

/** `line`: with nothing put in its place, the end of its line goes with it. */
interface Pair { old: string; new: string; all: boolean; line?: true }

/** One recorded change to a file: what was typed, against what was there. */
export interface Typed {
  at: number
  path: string
  how: { whole: string } | { pairs: readonly Pair[] } | { hunks: readonly Hunk[] } | { gone: true } | null
}

/** One moment at which a file changed. `typed`: the edit's place in the list it came in. */
interface Mark { at: number; order: number; to: { blob: string | null; /** The other branch came in with it: the file as that had it before, and has it now. */ brought?: { was: string | null; is: string | null } } | { edit: number } }

interface Track {
  path: string
  marks: Mark[]
  /** By mark: from an edit that did not fit until the next thing that is known. */
  lost: boolean[]
  /** Between which two moments something changed it that is not in the record. */
  doubt: Array<{ from: number; to: number }>
  apart: boolean
}

/** What the record does not have: these files are not what the edits make of them. */
export interface Hole { at: number; order: number; paths: string[]; /** Found in the folder as it is, and not at a commit. */ now?: true; /** Of these, an edit is recorded without what was typed: then it is that, as far as anybody knows. */ blind?: string[] }

export interface History {
  paths: readonly string[]
  /** `order`: a place in `moments`. */
  stood(path: string, order: number): Stood
  /** Whether something the record does not hold may have changed it by then: it is what the edits make of it, and the next commit says otherwise. */
  doubt(path: string, order: number): boolean
  /** What the change is counted from at that moment: the other branch moves on, and is then brought in. */
  base(path: string, order: number): Stood
  /** What has become of a file by then, without working out what is in it. Null: nothing yet. */
  seen(path: string, order: number): Seen | null
  /** Every moment there is something new, oldest first. */
  moments: readonly Moment[]
  holes: readonly Hole[]
}
export type Seen = 'new' | 'edited' | 'gone' | 'lost'
export type Moment = { at: number; edit: number } | { at: number; commit: number }

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** One place in a file, by whole lines: what stood there, and what stands there now. */
export interface Hunk {
  old: string[]
  new: string[]
  /** The line it begins at in the file before any of it, from 0, when the record says. */
  line?: number
  /** A line to look for first (`@@ function pay`). */
  below?: string
  /** It is the end of the file. */
  end?: true
  /** The file had, or has, no line end after its last line. */
  bare?: { old?: true; new?: true }
}

/** The hunks of a patch or a unified diff, by file: what each takes out and what it puts there, context on both sides. */
export function hunksOf(patch: string): Array<{ path: string; how: Typed['how'] }> {
  const files: Array<{ path: string; kind: 'add' | 'delete' | 'update'; hunks: Hunk[]; to?: string }> = []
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
    const h = files.at(-1)?.hunks.at(-1)
    if (l === '*** End of File') { if (open && h !== undefined) h.end = true; open = false; continue }
    // Where it went to is a file that nobody typed out.
    if (l.startsWith('*** Move to: ')) { const f = files.at(-1); if (f !== undefined) f.to = l.slice(13).trim(); open = false; continue }
    if (l.startsWith('*** ') || l.startsWith('diff ') || l.startsWith('index ')) { open = false; continue }
    if (l.startsWith('@@')) {
      const at = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/.exec(l), below = l.slice(2).trim()
      // With nothing taken out, the number is the line it goes after.
      files.at(-1)?.hunks.push({ old: [], new: [], ...(at !== null ? { line: Number(at[1]) - (at[2] === '0' ? 0 : 1) } : below !== '' && below !== '@@' ? { below } : {}) })
      open = true
      continue
    }
    if (!open || h === undefined) continue
    if (l.startsWith('\\')) { const s = all[i - 1]?.[0]; h.bare = { ...h.bare, ...(s === '+' ? {} : { old: true as const }), ...(s === '-' ? {} : { new: true as const }) }; continue }
    if (l[0] === '-' ) h.old.push(l.slice(1))
    else if (l[0] === '+') h.new.push(l.slice(1))
    else if (l[0] === ' ' || (l === '' && i < all.length - 1)) { h.old.push(l.slice(1)); h.new.push(l.slice(1)) }
  }
  return files.flatMap((f) => (f.to !== undefined ? [{ path: f.path, how: { gone: true as const } }, { path: f.to, how: null }] : [{
    path: f.path,
    how: f.kind === 'delete' ? { gone: true as const }
      : f.kind === 'add' ? { whole: f.hunks.flatMap((h) => h.new).map((t) => `${t}\n`).join('').replace(/\n$/, f.hunks.at(-1)?.bare?.new === true ? '' : '\n') }
        // A hunk with nothing to find has no place: it is not guessed.
        : f.hunks.length === 0 || f.hunks.some((h) => h.old.length === 0 && h.line === undefined) ? null
          : { hunks: f.hunks }
  }]))
}

/** The hunks put where they say they go, or null when one of them does not stand there. By whole lines: `out` is not found in `timeout`. */
function patched(text: string, hunks: readonly Hunk[]): string | null {
  const lines = text.split('\n')
  // The line end after the last line, which is no line.
  let bare = lines.at(-1) !== ''
  if (!bare) lines.pop()
  const stands = (at: number, old: readonly string[]): boolean => at >= 0 && at + old.length <= lines.length && old.every((l, i) => lines[at + i] === l)
  let from = 0, moved = 0
  for (const h of hunks) {
    let at = -1
    if (h.line !== undefined) at = h.line + moved
    else {
      if (h.below !== undefined) { const i = lines.findIndex((l, k) => k >= from && l.trim() === h.below); if (i === -1) return null; from = i + 1 }
      // The first place after the last one, which is where the tool that takes these puts it.
      if (h.end === true && stands(lines.length - h.old.length, h.old)) at = lines.length - h.old.length
      else for (let i = from; i + h.old.length <= lines.length; i++) if (stands(i, h.old)) { at = i; break }
    }
    if (!stands(at, h.old)) return null
    const last = at + h.old.length === lines.length
    if (h.bare?.old === true && !(last && bare)) return null
    lines.splice(at, h.old.length, ...h.new)
    if (last && h.bare !== undefined) bare = h.bare.new === true
    from = at + h.new.length
    moved += h.new.length - h.old.length
  }
  return lines.length === 0 ? '' : `${lines.join('\n')}${bare ? '' : '\n'}`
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
  const pair = (e: Record<string, unknown>): Pair | null => {
    const old = str(e.old_string) ?? str(e.old_str), now = str(e.new_string) ?? str(e.new_str)
    return old === undefined || now === undefined ? null : { old, new: now, all: e.replace_all === true, ...(now === '' && !old.endsWith('\n') && (n === 'edit' || n === 'multiedit') ? { line: true as const } : {}) }
  }
  if (n === 'write' || n === 'write_file' || n === 'create') { const whole = str(input.content) ?? str(input.file_text); return [{ path, how: whole === undefined ? null : { whole } }] }
  if (n === 'multiedit' && Array.isArray(input.edits)) { const pairs = input.edits.map((e) => (isRecord(e) ? pair(e) : null)); return [{ path, how: pairs.some((p) => p === null) ? null : { pairs: pairs as Pair[] } }] }
  if (n === 'edit' || n === 'edit_file' || n === 'str_replace') { const p = pair(input); return [{ path, how: p === null ? null : { pairs: [p] } }] }
  if (n === 'notebookedit') return [{ path, how: null }]
  return []
}

/** One edit on a file as it stood, or null when it does not fit. */
export function apply(was: string | null, how: Typed['how']): { text: string } | { none: true } | null {
  if (how === null) return null
  if ('gone' in how) return was === null ? null : { none: true }
  if ('whole' in how) return { text: how.whole }
  // A tool that edits a file with Windows line ends is given and gives plain ones, and writes them back as they were.
  const windows = was !== null && was.includes('\r\n') && !('pairs' in how && how.pairs.some((p) => p.old.includes('\r\n')))
  let text = was === null ? null : windows ? was.replaceAll('\r\n', '\n') : was
  // With both kinds of line end, which of them it leaves is the tool's own affair.
  if (windows && /(^|[^\r])\n/.test(was)) return null
  if ('hunks' in how) { const now = text === null ? null : patched(text, how.hunks); return now === null ? null : { text: windows ? now.replaceAll('\n', '\r\n') : now } }
  for (const p of how.pairs) {
    // An edit from nothing is how some tools make a file.
    if (p.old === '') { if (text === null || text === '') { text = p.new; continue } return null }
    if (text === null) return null
    const old = p.line === true && text.includes(`${p.old}\n`) ? `${p.old}\n` : p.old, i = text.indexOf(old)
    if (i === -1) return null
    text = p.all ? text.replaceAll(old, () => p.new) : text.slice(0, i) + p.new + text.slice(i + old.length)
  }
  return text === null ? null : { text: windows ? text.replaceAll('\n', '\r\n') : text }
}

/** The same on a file that may not be known: only being typed whole, or taken away, makes one known again. */
function after(was: Stood, how: Typed['how']): Stood {
  if (was !== null && 'not' in was && (how === null || 'pairs' in how || 'hunks' in how)) return { not: 'lost' }
  if (was !== null && 'not' in was) return how !== null && 'whole' in how ? { text: how.whole } : null
  const next = apply(was === null ? null : was.text, how)
  return next === null ? { not: 'lost' } : 'none' in next ? null : next
}

/** Playing a file starts again from a text kept every so many edits, so that any moment of a long history is near one. */
const KEEP = 40

export function historyOf(git: ReplayGit, typed: readonly Typed[], relative: (path: string) => string | null, placed: ReadonlyMap<number, number> = new Map()): History {
  // One order for both. A commit's time is a whole second, so it goes after everything typed in that second and the playing says where it belongs.
  const commitAt = (c: number): number => placed.get(c) ?? (git.commits[c] as ReplayGit['commits'][number]).at + 999
  const edits = typed.map((t, i) => ({ ...t, i, rel: relative(t.path) })).filter((t) => t.rel !== null).sort((a, b) => a.at - b.at || a.i - b.i)
  const moments: Moment[] = []
  {
    let c = 0
    // Commits are in git's own order whatever their clocks say.
    for (const e of edits) {
      while (c < git.commits.length && git.commits[c]?.now !== true && commitAt(c) < e.at) moments.push({ at: commitAt(c), commit: c++ })
      moments.push({ at: e.at, edit: e.i })
    }
    // The folder as it is has everything that was typed in it.
    while (c < git.commits.length) moments.push({ at: git.commits[c]?.now === true ? Math.max(commitAt(c), (edits.at(-1)?.at ?? 0) + 999) : commitAt(c), commit: c++ })
  }

  const text = (blob: string | null): Stood => {
    if (blob === null) return null
    const b = git.blobs[blob]
    return b === undefined ? { not: 'unread' } : b
  }
  const tracks = new Map<string, Track>(), apart = new Set(git.apart)
  /** Where a file shows that a commit was made before something typed in its second. */
  const early = new Map<number, number>()
  const track = (path: string): Track => {
    let t = tracks.get(path)
    if (t === undefined) tracks.set(path, t = { path, marks: [{ at: -Infinity, order: -1, to: { blob: git.files[path] ?? null } }], lost: [], doubt: [], apart: apart.has(path) })
    return t
  }
  for (const path of Object.keys(git.files)) track(path)
  moments.forEach((m, order) => {
    if ('edit' in m) { track(relative((typed[m.edit] as Typed).path) as string).marks.push({ at: m.at, order, to: { edit: m.edit } }); return }
    const commit = git.commits[m.commit] as ReplayGit['commits'][number]
    // A commit vouches for every file it holds, the ones it did not write as well.
    for (const [path, t] of tracks) {
      if (t.apart || commit.later?.includes(path) === true) continue
      const last = lastBlob(t)
      const now = path in commit.files ? commit.files[path] as string | null : last
      const before = commit.base === undefined ? null : baseBy(m.commit)[path] ?? null, theirs = commit.base?.[path] ?? null
      // A file the other branch changed and this commit did not: then what they changed in it was left out.
      if (path in commit.files || 'edit' in (t.marks.at(-1) as Mark).to || theirs !== before) t.marks.push({ at: m.at, order, to: { blob: now, ...(theirs === before ? {} : { brought: { was: before, is: theirs } }) } })
    }
  })

  /** What the change was counted from until this commit. */
  function baseBy(c: number): Record<string, string | null> { for (let i = c - 1; i >= 0; i--) { const b = git.commits[i]?.base; if (b !== undefined) return b } return git.files }

  const commits = moments.flatMap((m, order) => ('commit' in m ? [order] : []))
  const kept = new Map<string, Map<number, Stood>>()
  const holes = new Map<number, Set<string>>(), blind = new Map<number, string[]>()
  for (const t of tracks.values()) {
    const saved = new Map<number, Stood>()
    kept.set(t.path, saved)
    settle(t, saved)
  }
  // Told once more with those commits in their places, so that a hand-over does not show what was typed after it.
  if (early.size > 0 && placed.size === 0) return historyOf(git, typed, relative, early)

  /** Plays one file through, and marks what cannot be known. */
  function settle(t: Track, saved: Map<number, Stood>): void {
    let was: Stood = t.apart ? { not: 'apart' } : null, since = 0, brokeAt = -1, played = 0
    for (let i = t.apart ? 1 : 0; i < t.marks.length; i++) {
      const m = t.marks[i] as Mark
      if ('blob' in m.to) {
        const said = text(m.to.blob)
        // A picture is known by which one it is, and not by what is in it.
        const { brought } = m.to, { to: had } = t.marks[i - 1] ?? m, other = brought === undefined && said !== null && 'not' in said && 'blob' in had && had.blob !== null && had.blob !== m.to.blob
        const kept = !other && (same(was, said) || plainer(was, said))
        if (i > 0 && kept && brought !== undefined && [was, text(brought.was), text(brought.is)].every(readable) && !joined(said, said, text(brought.was), text(brought.is))) hole(t, m, i, since)
        if (i > 0 && !kept) {
          // Typed in the same second as the commit, and after it: git has the file before those.
          const late = laterThan(t, i, said)
          if (late !== null) {
            const [moved] = t.marks.splice(i, 1)
            const next = t.marks[late] as Mark, c = (moments[(moved as Mark).order] as { commit: number }).commit
            early.set(c, Math.min(early.get(c) ?? Infinity, next.at - 0.5))
            t.marks.splice(late, 0, { ...(moved as Mark), at: next.at, order: next.order - 0.5 })
            // Again from the last thing git vouched for.
            for (const k of saved.keys()) if (k > since) saved.delete(k)
            i = since; was = vouched(t, since); brokeAt = -1; played = 0
            continue
          }
          // What the other branch brought in is no hole: git did that, and says so. What neither of the two has is one.
          if (brought === undefined || !joined(was, said, text(brought.was), text(brought.is))) hole(t, m, i, since)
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
        if (how === null || 'pairs' in how || 'hunks' in how) continue
        for (let k = brokeAt; k < i; k++) t.lost[k] = true
        brokeAt = -1
      }
      const had = was, { how } = typed[m.to.edit] as Typed
      was = after(was, how)
      if (was !== null && 'not' in was) {
        brokeAt = i
        // An edit that does not fit says that the file was not what it is shown as before it, whatever came after.
        if (how !== null && (had === null || 'text' in had)) t.doubt.push({ from: (t.marks[since] as Mark).order, to: m.order })
        continue
      }
      if (++played % KEEP === 0) saved.set(i, was)
    }
    if (brokeAt !== -1) for (let k = brokeAt; k < t.marks.length; k++) t.lost[k] = true
  }

  /** From `since`, the last thing git vouched for, to this commit something happened that is in no record. */
  function hole(t: Track, m: Mark, i: number, since: number): void {
    const set = holes.get(m.order) ?? new Set<string>()
    set.add(t.path)
    holes.set(m.order, set)
    if (t.marks.slice(since + 1, i).some((k) => 'edit' in k.to && (typed[k.to.edit] as Typed).how === null)) blind.set(m.order, [...blind.get(m.order) ?? [], t.path].sort())
    t.doubt.push({ from: Math.max((t.marks[since] as Mark).order, commits.filter((o) => o < m.order).at(-1) ?? -1), to: m.order })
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
    let was: Stood = 'blob' in at.to ? t.apart ? { not: 'apart' } : text(at.to.blob) : kept.get(t.path)?.get(k) ?? null
    for (k++; k <= i; k++) was = after(was, (typed[((t.marks[k] as Mark).to as { edit: number }).edit] as Typed).how)
    return was
  }

  const markAt = (t: Track, order: number): number => {
    let lo = 0, hi = t.marks.length - 1
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if ((t.marks[mid] as Mark).order <= order) lo = mid; else hi = mid - 1 }
    return lo
  }
  // The other branch gave a file another name, and git carried the work over to it: two files that differ, and nobody did it.
  for (const [order, paths] of holes) for (const path of paths) {
    const here = broughtAt(path, order)
    if (here === null || here.brought.was !== null || here.brought.is === null) continue
    for (const [name, t] of tracks) {
      const there = broughtAt(name, order)
      if (there === null || there.brought.was === null || there.brought.is !== null || there.blob !== null) continue
      if (!joined(play(t, there.i - 1), text(here.blob), text(there.brought.was), text(here.brought.is))) continue
      for (const p of [path, name]) { paths.delete(p); if (blind.has(order)) blind.set(order, (blind.get(order) as string[]).filter((b) => b !== p)); const own = tracks.get(p) as Track; own.doubt = own.doubt.filter((d) => d.to !== order) }
      if (paths.size === 0) holes.delete(order)
      break
    }
  }
  function broughtAt(path: string, order: number): { i: number; blob: string | null; brought: { was: string | null; is: string | null } } | null {
    const t = tracks.get(path) as Track, i = t.marks.findIndex((m) => m.order === order), to = t.marks[i]?.to
    return to !== undefined && 'blob' in to && to.brought !== undefined ? { i, blob: to.blob, brought: to.brought } : null
  }

  const bases = git.commits.flatMap((c, i) => (c.base === undefined ? [] : [{ order: moments.findIndex((m) => 'commit' in m && m.commit === i), base: c.base }]))
  const nowOrder = git.commits.at(-1)?.now === true ? moments.length - 1 : -1
  let last: { path: string; i: number; was: Stood } | null = null
  return {
    paths: [...tracks.keys()].sort(),
    moments,
    holes: [...holes].sort((a, b) => a[0] - b[0]).map(([order, paths]) => ({ at: (moments[Math.ceil(order)] as Moment).at, order: Math.ceil(order), paths: [...paths].sort(), ...(nowOrder === Math.ceil(order) ? { now: true as const } : {}), ...((blind.get(order)?.length ?? 0) > 0 ? { blind: blind.get(order) as string[] } : {}) })),
    stood(path, order) {
      const t = tracks.get(path)
      if (t === undefined) return null
      const i = markAt(t, order)
      if (t.lost[i] === true) return { not: t.apart ? 'apart' : 'lost' }
      if (last?.path === path && last.i === i) return last.was
      last = { path, i, was: play(t, i) }
      return last.was
    },
    seen(path, order) {
      const t = tracks.get(path)
      if (t === undefined) return null
      const i = markAt(t, order)
      if (i === 0) return null
      if (t.lost[i] === true) return 'lost'
      const { to } = t.marks[i] as Mark
      const none = 'blob' in to ? to.blob === null : (() => { const how = (typed[to.edit] as Typed).how; return how !== null && 'gone' in how })()
      return none ? 'gone' : !t.apart && (git.files[path] ?? null) === null ? 'new' : 'edited'
    },
    doubt(path, order) { return tracks.get(path)?.doubt.some((d) => order > d.from && order < d.to) === true },
    base(path, order) { return apart.has(path) ? { not: 'apart' } : text((bases.filter((b) => b.order <= order).at(-1)?.base ?? git.files)[path] ?? null) }
  }
}

const lastBlob = (t: Track): string | null => { for (let i = t.marks.length - 1; i >= 0; i--) { const to = (t.marks[i] as Mark).to; if ('blob' in to) return to.blob } return null }
/**
 * Whether what came of joining the two is made of the two: no line that neither has, none of ours gone that they did not take out, and
 * none of theirs gone that we did not, none more or less often than the two account for, and none in another order than either gave it.
 * Where the two clashed, git writes both of them down with a mark around each, and then a line of both may be there twice.
 * It never says that a join was clean, only that nothing else shows in it.
 */
function joined(ours: Stood, is: Stood, was: Stood, theirs: Stood): boolean {
  if (same(ours, was) || same(ours, theirs)) return same(is, theirs)
  const of = (s: Stood): Map<string, number[]> | null => {
    if (s !== null && 'not' in s) return null
    const at = new Map<string, number[]>()
    if (s !== null) s.text.split(/\r?\n/).forEach((l, k) => { const a = at.get(l); if (a === undefined) at.set(l, [k]); else a.push(k) })
    return at
  }
  const bare = is !== null && 'text' in is ? unclashed(is.text) : null, clash = bare !== null
  const o = of(ours), i = of(bare === null ? is : { text: bare }), w = of(was), t = of(theirs)
  if (o === null || i === null || w === null || t === null) return false
  const often = (m: Map<string, number[]>, l: string): number => m.get(l)?.length ?? 0
  // Both may have put the same line in, and then it is there once. One that only one of them put in has to be there. Of a line that stood
  // there before, as a blank one or a lone bracket does, git may take the two for one place, and nobody can say which of them went.
  const counted = [...new Set([...i.keys(), ...o.keys(), ...t.keys()])].every((l) => { const a = often(o, l), b = often(t, l), both = a + b - often(w, l); return often(i, l) >= (often(w, l) === 0 ? Math.max(a, b) : Math.min(a, b, both)) && often(i, l) <= (clash ? a + b : Math.max(a, b, both)) })
  // By the lines that stand once in each of the two.
  const inOrder = (a: Map<string, number[]>, b: Map<string, number[]>): boolean => { let last = -1; for (const [l, at] of a) { const to = b.get(l); if (at.length !== 1 || to?.length !== 1) continue; if ((to[0] as number) < last) return false; last = to[0] as number } return true }
  return counted && (inOrder(i, o) || !inOrder(w, t)) && (inOrder(i, t) || !inOrder(w, o))
}
/** A file without the marks git puts around two sides that clashed, and without what stood there before, which some have git write down too. Null when it has none. One look at each line, or a file full of marks that never end holds up the page. */
function unclashed(text: string): string | null {
  const lines = text.split('\n'), drop = new Set<number>()
  let open = -1, was = -1, mid = -1
  lines.forEach((l, k) => {
    if (l.startsWith('<<<<<<< ')) { open = k; was = mid = -1 }
    else if (open === -1) return
    else if (mid === -1 && /^\|{7}( |\r?$)/.test(l)) was = k
    else if (mid === -1 && /^={7}\r?$/.test(l)) mid = k
    else if (mid !== -1 && l.startsWith('>>>>>>> ')) {
      drop.add(open).add(k)
      for (let n = was === -1 ? mid : was; n <= mid; n++) drop.add(n)
      open = -1
    }
  })
  return drop.size === 0 ? null : lines.filter((_, k) => !drop.has(k)).join('\n')
}
/** Typed with Windows line ends, and kept by git with plain ones: the same lines, and nobody changed them. */
const plainer = (was: Stood, said: Stood): boolean => was !== null && said !== null && 'text' in was && 'text' in said && !said.text.includes('\r\n') && was.text.includes('\r\n') && was.text.replaceAll('\r\n', '\n') === said.text
const readable = (s: Stood): boolean => s === null || 'text' in s
const same = (a: Stood, b: Stood): boolean => a === null || b === null ? a === b : 'text' in a ? 'text' in b && a.text === b.text : 'not' in b && a.not === b.not && a.not !== 'lost'
