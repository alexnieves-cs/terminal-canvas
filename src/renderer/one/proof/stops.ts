import type { History, Moment, Stood } from './history'
import { safe, typedOf, type Phase, type Step } from './steps'

/**
 * M1212. WHERE THE SLIDER STOPS: for each step of the walk, the moment of the
 * history it stands at, what it is compared with, which breaks and fixes belong
 * together, and how long each is shown when it plays by itself.
 *
 * Pure. `scripts/verify-one-replay-player.cjs`.
 */

/** For each step, the place in `history.moments` whose files it shows. -1: where the work began. */
export function ordersOf(steps: readonly Step[], history: Pick<History, 'moments' | 'holes'>): number[] {
  const byEdit = new Map<number, number>(), commits: Array<{ from: number; order: number }> = []
  history.moments.forEach((m: Moment, order) => { if ('edit' in m) byEdit.set(m.edit, order); else commits.push({ from: Math.floor(m.at / 1000) * 1000, order }) })
  const { from } = typedOf(steps)
  const holes = [...history.holes]
  let now = -1, c = 0
  const out = steps.map((s, i) => {
    let own = -1
    if (s.kind === 'edit') for (let k = 0; k < s.made.length; k++) own = Math.max(own, byEdit.get((from[i] as number) + k) ?? -1)
    else if (s.kind === 'hole') own = holes.shift()?.order ?? -1
    // The commit a hand-over was made for is a moment before the hand-over is written down.
    else if (s.kind === 'event') for (; c < commits.length && (commits[c] as { from: number }).from <= s.at; c++) own = (commits[c] as { order: number }).order
    now = Math.max(now, own)
    return now
  })
  // It ends on what git has.
  const last = steps.at(-1)
  if (last?.kind === 'event' && last.event.kind === 'accepted') out[out.length - 1] = history.moments.length - 1
  return out
}

/** The step a step is compared with. What was handed over is compared with the hand-over before it: all of the fix, and not its last edit. */
export function comparedWith(steps: readonly Step[], at: number): number {
  const s = steps[at]
  if (s?.kind !== 'event' || (s.event.kind !== 'built' && s.event.kind !== 'fixed')) return at - 1
  for (let i = at - 1; i >= 0; i--) if ((steps[i] as Step).kind === 'event') return i
  return at - 1
}

const broke = (s: Step): boolean => s.kind === 'event' && (s.event.kind === 'found' || s.event.kind === 'sent-back' || (s.event.kind === 'read' && !s.event.clean))

/** Every time it was broken or sent back, and the fix that answered it. */
export function breaksOf(steps: readonly Step[]): Array<{ at: number; fix?: number }> {
  const out: Array<{ at: number; fix?: number }> = []
  steps.forEach((s, i) => {
    if (broke(s)) out.push({ at: i })
    else if (s.kind === 'event' && (s.event.kind === 'fixed' || s.event.kind === 'built')) for (const b of out) b.fix ??= i
  })
  return out
}

const PHASE_WORDS: Record<Phase, string> = { build: 'Build', break: 'Test', fix: 'Fix', read: 'Read' }
/** The word on a step. It is a break only where it broke: trying to, and not being able to, is a test. */
export const partOf = (s: Step): string | null => { const p = phaseOf(s); return p === null ? null : s.kind === 'event' && s.event.kind === 'found' ? 'Break' : PHASE_WORDS[p] }
/** Which part of the work a step belongs to, or null for what is nobody's go at it. */
export function phaseOf(s: Step): Phase | null {
  if (s.kind === 'edit' || s.kind === 'run' || s.kind === 'browse') return s.phase
  if (s.kind === 'hole') return null
  switch (s.event.kind) {
    case 'built': return 'build'
    case 'fixed': return 'fix'
    case 'found': case 'held': return 'break'
    case 'read': return 'read'
    default: return null
  }
}

/** The files a step changed, by the names the change has for them. */
export function filesAt(steps: readonly Step[], at: number, relative: (path: string) => string | null): string[] {
  const s = steps[at]
  if (s?.kind === 'hole') return s.paths
  if (s?.kind === 'edit') return [...new Set(s.made.flatMap((t) => relative(t.path) ?? []))]
  const from = comparedWith(steps, at)
  if (from === at - 1) return []
  const all = new Set<string>()
  for (let i = from + 1; i < at; i++) for (const p of filesAt(steps, i, relative)) all.add(p)
  return [...all].sort()
}

/* ── Playing by itself ──────────────────────────────────────────────────── */

const EDIT_MS = 750, WHOLE_MS = 75_000
/** However much was typed in one go, it goes by in this many stops. */
const GO_STOPS = 14
const holdOf = (s: Step): number => {
  if (s.kind === 'edit') return EDIT_MS
  if (s.kind === 'run') return s.failed ? 1700 : EDIT_MS
  // A picture takes longer to look at than a line.
  if (s.kind === 'browse') return s.did.refused !== undefined ? 1700 : s.did.picture !== undefined ? 1400 : EDIT_MS
  if (s.kind === 'hole') return 2000
  if (broke(s)) return 4500
  return s.event.kind === 'fixed' ? 3600 : s.event.kind === 'assigned' ? 1200 : 2600
}

/** The steps it stands on when it plays, and for how long each. Every event is one of them; a long run of edits goes by in strides. */
export function paceOf(steps: readonly Step[]): Array<{ at: number; ms: number }> {
  const out: Array<{ at: number; ms: number }> = []
  let run: number[] = []
  const flush = (): void => {
    const by = Math.max(1, Math.ceil(run.length / GO_STOPS))
    // The last of a run is where it ended up, so it is counted from there.
    run.forEach((at, k) => { if ((run.length - 1 - k) % by === 0) out.push({ at, ms: holdOf(steps[at] as Step) }) })
    run = []
  }
  steps.forEach((s, at) => {
    if (s.kind === 'edit' || (s.kind === 'run' && !s.failed) || (s.kind === 'browse' && s.did.refused === undefined)) { run.push(at); return }
    flush()
    out.push({ at, ms: holdOf(s) })
  })
  flush()
  const all = out.reduce((n, o) => n + o.ms, 0), rate = Math.max(0.45, Math.min(1, WHOLE_MS / Math.max(1, all)))
  return out.map((o) => ({ at: o.at, ms: Math.round(o.ms * rate) }))
}

/* ── One file, as it stood ──────────────────────────────────────────────── */

/** Past this many differing lines, the exact shortest way there is not worth the wait. */
const DIFF_MAX = 1500

/** For every line of `b`, the line of `a` it was, or -1 when it is new. The shortest edit (Myers), after what is the same at both ends. */
export function matchLines(a: readonly string[], b: readonly string[]): Int32Array {
  const was = new Int32Array(b.length).fill(-1)
  let top = 0, endA = a.length, endB = b.length
  while (top < endA && top < endB && a[top] === b[top]) { was[top] = top; top++ }
  while (endA > top && endB > top && a[endA - 1] === b[endB - 1]) { endA--; endB--; was[endB] = endA }
  const n = endA - top, m = endB - top
  if (n === 0 || m === 0) return was
  const max = Math.min(n + m, DIFF_MAX), v = new Int32Array(2 * max + 3), trail: Int32Array[] = []
  const mid = max + 1
  let found = -1
  for (let d = 0; d <= max && found === -1; d++) {
    trail.push(v.slice(mid - d - 1, mid + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && (v[mid + k - 1] as number) < (v[mid + k + 1] as number)) ? v[mid + k + 1] as number : (v[mid + k - 1] as number) + 1
      let y = x - k
      while (x < n && y < m && a[top + x] === b[top + y]) { x++; y++ }
      v[mid + k] = x
      if (x >= n && y >= m) { found = d; break }
    }
  }
  if (found === -1) {
    // Too far apart to walk: a line that stands once in both, in the same order, is the same line.
    const at = new Map<string, number>()
    for (let i = top; i < endA; i++) at.set(a[i] as string, at.has(a[i] as string) ? -1 : i)
    let last = top - 1
    for (let j = top; j < endB; j++) { const i = at.get(b[j] as string) ?? -1; if (i > last) { was[j] = i; last = i } }
    return was
  }
  let x = n, y = m
  for (let d = found; d > 0; d--) {
    const p = trail[d] as Int32Array, get = (k: number): number => p[k + d + 1] as number
    const k = x - y
    const from = k === -d || (k !== d && get(k - 1) < get(k + 1)) ? k + 1 : k - 1
    const px = get(from), py = px - from
    while (x > px && y > py && x > 0 && y > 0 && a[top + x - 1] === b[top + y - 1]) { x--; y--; was[top + y] = top + x }
    x = px; y = py
  }
  while (x > 0 && y > 0) { x--; y--; was[top + y] = top + x }
  return was
}

export interface Row {
  text: string
  /** Its number in the file as it stood. None for a line that had just gone. */
  n?: number
  /** `add` and `del`: since the step it is compared with. `mine`: part of the change, from before that. */
  is: 'add' | 'del' | 'mine' | 'same'
}
export interface Sheet { rows: Row[]; /** Since the step it is compared with. */ added: number; removed: number; /** Of the whole change. */ all: { added: number; removed: number }; /** The first row that is new here, else the first of the change. */ first: number; /** The longest line, in letters. */ wide: number }

const kept: Array<{ text: string; lines: string[] }> = []
/** A file's lines as they may be shown. Scrubbed whole, and the last few are kept: the slider asks for the same ones over and over. */
export function linesOf(text: string): string[] {
  const i = kept.findIndex((k) => k.text === text)
  if (i !== -1) { const [k] = kept.splice(i, 1); kept.push(k as { text: string; lines: string[] }); return (k as { lines: string[] }).lines }
  const lines = text === '' ? [] : safe(text).replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')
  kept.push({ text, lines })
  if (kept.length > 24) kept.shift()
  return lines
}

const textOf = (s: Stood): string[] | null => (s === null ? [] : 'text' in s ? linesOf(s.text) : null)

/** A file at one stop, or null when it is not known there. Compared with one that is not known, nothing is called new. */
export function sheetOf(is: Stood, was: Stood, base: Stood): Sheet | null {
  const now = textOf(is)
  if (now === null) return null
  const before = textOf(was) ?? now, start = textOf(base)
  const from = matchLines(before, now), whole = start === null ? null : matchLines(start, now)
  const rows: Row[] = []
  let next = 0, added = 0, removed = 0, own = 0, first = -1, mine = -1, wide = 0
  const gone = (until: number): void => { for (; next < until; next++) { if (first === -1) first = rows.length; removed++; wide = Math.max(wide, (before[next] as string).length); rows.push({ text: before[next] as string, is: 'del' }) } }
  // What went out stands before what came in its place, so each gap is emptied where it begins.
  const upTo = new Int32Array(now.length + 1).fill(before.length)
  for (let j = now.length - 1; j >= 0; j--) upTo[j] = from[j] === -1 ? upTo[j + 1] as number : from[j] as number
  now.forEach((text, j) => {
    const i = from[j] as number, ours = whole !== null && whole[j] === -1
    gone(upTo[j] as number)
    if (i !== -1) next = i + 1
    if (ours) own++
    if (i === -1) { if (first === -1) first = rows.length; added++ } else if (ours && mine === -1) mine = rows.length
    wide = Math.max(wide, text.length)
    rows.push({ text, n: j + 1, is: i === -1 ? 'add' : ours ? 'mine' : 'same' })
  })
  gone(before.length)
  const lost = start === null ? 0 : start.length - (now.length - own)
  return { rows, added, removed, all: { added: own, removed: lost }, first: first !== -1 ? first : Math.max(0, mine), wide }
}

