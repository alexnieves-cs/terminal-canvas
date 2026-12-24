import { some } from './forms'

/**
 * M1221. A CHANGE, as rows somebody can review: from a git patch, or from what
 * an agent's own edit says it replaced. The short form is the first changed
 * lines with the one on each side of them. Pure; `verify-one-depth.cjs`.
 */
export type Sign = '+' | '-' | ' '
export interface ChangeLine { sign: Sign; text: string; /** Its number before and after, where known. */ was?: number; now?: number }
export interface Hunk { /** What git says it is in. */ within?: string; lines: ChangeLine[] }
export interface ChangeFile {
  path: string
  /** What it was called, if that changed. */
  from?: string
  is: 'changed' | 'added' | 'deleted'
  hunks: Hunk[]
  /** Not text, or not read, said in words: there is nothing to show for it. */
  note?: string
}

export type Row =
  | { kind: 'file'; key: string; file: number }
  | { kind: 'gap'; key: string; file: number; words: string }
  | { kind: 'note'; key: string; file: number; words: string }
  | { kind: 'line'; key: string; file: number; line: ChangeLine; /** The line it took the place of, or that took its place. */ twin?: string }

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/
const unquote = (p: string): string => { if (!p.startsWith('"')) return p; try { return new TextDecoder().decode(Uint8Array.from([...p.slice(1, -1).matchAll(/\\([0-7]{3})|\\(.)|([^\\]+)/g)].flatMap((m) => (m[1] !== undefined ? [parseInt(m[1], 8)] : m[2] !== undefined ? [({ n: 10, t: 9 } as Record<string, number>)[m[2]] ?? m[2].charCodeAt(0)] : [...new TextEncoder().encode(m[3] ?? '')])))) } catch { return p } }
const side = (p: string): string => unquote(p.replace(/\t.*$/, '')).replace(/^[ab]\//, '')

/** What `git diff` prints. `path` names a patch that has no head of its own. */
export function readPatch(patch: string, path = ''): ChangeFile[] {
  const out: ChangeFile[] = []
  let file: ChangeFile | undefined, hunk: Hunk | undefined, was = 0, now = 0, oldLeft = 0, newLeft = 0
  const begin = (p: string): ChangeFile => { file = { path: p, is: 'changed', hunks: [] }; hunk = undefined; out.push(file); return file }
  for (const line of patch.replace(/\n$/, '').split('\n')) {
    // Counted, not guessed from its first letter: a removed line of "-- x" looks like a file's head.
    if (hunk !== undefined && (oldLeft > 0 || newLeft > 0)) {
      const c = line[0]
      if (c === '+') { hunk.lines.push({ sign: '+', text: line.slice(1), now: now++ }); newLeft -= 1; continue }
      if (c === '-') { hunk.lines.push({ sign: '-', text: line.slice(1), was: was++ }); oldLeft -= 1; continue }
      if (c === ' ' || line === '') { hunk.lines.push({ sign: ' ', text: line.slice(1), was: was++, now: now++ }); oldLeft -= 1; newLeft -= 1; continue }
      if (c === '\\') continue
    }
    const h = HUNK.exec(line)
    if (h !== null) {
      file ??= begin(path)
      was = Number(h[1]); now = Number(h[3]); oldLeft = Number(h[2] ?? 1); newLeft = Number(h[4] ?? 1)
      hunk = { lines: [], ...(h[5] === '' || h[5] === undefined ? {} : { within: h[5] }) }
      file.hunks.push(hunk)
    } else if (line.startsWith('diff --git ')) { const m = /^diff --git (?:"?a\/)(.*?)"? "?b\/(.*?)"?$/.exec(line); begin(m?.[2] ?? path) }
    else if (line.startsWith('--- ')) { if (file === undefined || file.hunks.length > 0) begin(path); const p = side(line.slice(4)); if (file !== undefined && p === '/dev/null') file.is = 'added'; else if (file !== undefined && file.path === '') file.path = p }
    else if (line.startsWith('+++ ') && file !== undefined) { const p = side(line.slice(4)); if (p === '/dev/null') file.is = 'deleted'; else file.path = p }
    else if (file !== undefined && line.startsWith('new file')) file.is = 'added'
    else if (file !== undefined && line.startsWith('deleted file')) file.is = 'deleted'
    else if (file !== undefined && line.startsWith('rename from ')) file.from = unquote(line.slice(12))
    else if (file !== undefined && line.startsWith('rename to ')) file.path = unquote(line.slice(10))
    else if (file !== undefined && (line.startsWith('Binary files ') || line === 'GIT binary patch')) file.note = 'Not text, so its lines cannot be shown'
  }
  for (const f of out) if (f.hunks.length === 0 && f.note === undefined) f.note = f.from !== undefined ? 'Moved, and nothing in it changed' : f.is === 'added' ? 'An empty file' : f.is === 'deleted' ? 'It was empty' : 'Only its permissions changed'
  return out
}

export interface Tally { added: number; gone: number }
export function tallyOf(files: readonly ChangeFile[]): Tally {
  let added = 0, gone = 0
  for (const f of files) for (const h of f.hunks) for (const l of h.lines) { if (l.sign === '+') added += 1; else if (l.sign === '-') gone += 1 }
  return { added, gone }
}
/** "+12 −3". Empty when no line changed. */
export const tally = ({ added, gone }: Tally): string => [added > 0 ? `+${added}` : '', gone > 0 ? `−${gone}` : ''].filter((x) => x !== '').join(' ')

export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1) || path

/** Everything, in order. `alone`: one file whose name stands over it already. */
export function rowsOf(files: readonly ChangeFile[], alone = files.length === 1): Row[] {
  const rows: Row[] = []
  let n = 0
  files.forEach((f, file) => {
    if (!alone) rows.push({ kind: 'file', key: `f${file}`, file })
    if (f.note !== undefined) rows.push({ kind: 'note', key: `n${file}`, file, words: f.note })
    let last = 0
    f.hunks.forEach((h, i) => {
      const from = h.lines.find((l) => l.was !== undefined)?.was
      // Between two parts of an agent's edit nobody said how far apart they are.
      const skipped = from === undefined ? undefined : from - last - 1
      if (skipped === undefined ? i > 0 : skipped > 0) rows.push({ kind: 'gap', key: `g${file}.${i}`, file, words: `${skipped === undefined ? 'Further on' : some(skipped, 'line')} ${skipped === undefined ? '' : 'the same'}${h.within === undefined ? '' : ` · ${h.within}`}`.replace(/ $/, '').replace('  ', ' ') })
      for (const l of h.lines) if (l.was !== undefined) last = l.was
      h.lines.forEach((line, at) => { const twin = line.sign === ' ' ? undefined : twinOf(h.lines, at); rows.push({ kind: 'line', key: `l${n++}`, file, line, ...(twin === undefined ? {} : { twin }) }) })
    })
  })
  return rows
}

/** Longer runs than this are new text, not lines that were touched. */
const MATCHED = 40
/** As many went as came, one after the other: the third that went is what the third that came was. */
function twinOf(lines: readonly ChangeLine[], at: number): string | undefined {
  const sign = lines[at]?.sign
  let from = at, to = at
  // It stops looking at MATCHED: looked through to its ends for each of its lines, a new file of 50,000 took 17 seconds.
  while (to - from < MATCHED && lines[from - 1]?.sign === sign) from -= 1
  while (to - from < MATCHED && lines[to + 1]?.sign === sign) to += 1
  const n = to - from + 1
  if (n > MATCHED) return undefined
  const other = sign === '-' ? '+' : '-', start = sign === '-' ? to + 1 : from - n
  for (let i = start; i < start + n; i += 1) if (lines[i]?.sign !== other) return undefined
  if (lines[sign === '-' ? start + n : start - 1]?.sign === other) return undefined
  return lines[start + at - from]?.text
}

/** The part two lines do not share: [from, to) in `text`. Null when they have too little in common for it to say anything. */
export function differs(text: string, twin: string): [number, number] | null {
  let a = 0, b = 0
  const most = Math.min(text.length, twin.length)
  while (a < most && text[a] === twin[a]) a += 1
  while (b < most - a && text[text.length - 1 - b] === twin[twin.length - 1 - b]) b += 1
  const same = text.slice(0, a).trim().length + text.slice(text.length - b).trim().length
  return same * 3 < Math.max(text.trim().length, twin.trim().length) || a >= text.length - b ? null : [a, text.length - b]
}

export interface ChangeForms { line: string; short: Row[]; more: string }
const SHORT_ROWS = 12
const NAMES = 3
/** One line for a change: the change itself when it is one small line, else how much, where. */
export function changeForms(files: readonly ChangeFile[], rows: readonly Row[]): ChangeForms {
  const all = tallyOf(files), line = lineFor(files, all)
  const changed = rows.flatMap((r, i) => (r.kind === 'line' && r.line.sign !== ' ' ? [i] : []))
  const want = new Set<number>()
  let lines = 0
  const take = (i: number): void => { if (!want.has(i)) { want.add(i); if (rows[i]?.kind === 'line') lines += 1 } }
  for (const [n, i] of changed.entries()) {
    if (lines >= SHORT_ROWS) break
    for (const at of [i - 1, i, i + 1]) {
      const r = rows[at]
      if (r === undefined || r.file !== rows[i]?.file) continue
      // The line after belongs only once it is the last of its run: a changed one has its own turn.
      if (at !== i && (r.kind !== 'line' || (r.line.sign !== ' ' && at !== changed[n - 1]))) continue
      take(at)
    }
  }
  // Each stands under its file's name, and a file with nothing but a note is itself a line.
  for (const i of [...want]) { const f = rows[i]?.file, head = rows.findIndex((r) => r.kind === 'file' && r.file === f); if (head !== -1) want.add(head) }
  if (changed.length === 0) rows.slice(0, SHORT_ROWS).forEach((_, i) => want.add(i))
  const at = [...want].sort((a, b) => a - b), short: Row[] = []
  at.forEach((i, n) => {
    const before = at[n - 1], row = rows[i] as Row
    if (row.kind === 'line' && before !== undefined && before !== i - 1 && rows[before]?.kind === 'line') short.push({ kind: 'gap', key: `s${i}`, file: row.file, words: '' })
    short.push(row)
  })
  const leftOut = changed.filter((i) => !want.has(i)).length
  const seen = new Set(at.map((i) => rows[i]?.file)), unseen = files.length - seen.size
  const around = rows.filter((r, i) => r.kind === 'line' && !want.has(i)).length
  const more = leftOut > 0 || unseen > 0
    ? `${leftOut > 0 ? some(leftOut, 'more changed line') : ''}${leftOut > 0 && unseen > 0 ? ', ' : ''}${unseen > 0 ? some(unseen, 'more file') : ''}`
    : around > 0 ? `${some(around, 'line')} around it` : ''
  return { line, short, more }
}

function lineFor(files: readonly ChangeFile[], all: Tally): string {
  const f = files[0]
  if (f === undefined) return 'Nothing changed'
  const much = tally(all)
  if (files.length > 1) {
    const names = files.slice(0, files.length > NAMES + 1 ? NAMES : NAMES + 1).map((x) => baseName(x.path)), rest = files.length - names.length
    return `${files.length} files${much === '' ? '' : ` ${much}`}: ${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`
  }
  if (much === '') return f.note ?? 'Nothing changed'
  const lines = f.hunks.flatMap((h) => h.lines), one = (s: Sign): string => (lines.find((l) => l.sign === s)?.text ?? '').trim()
  if (all.added === 1 && all.gone === 1 && one('-').length + one('+').length <= 90 && one('-') !== '' && one('+') !== '') return `${one('-')} → ${one('+')}`
  if (all.added === 1 && all.gone === 0 && one('+') !== '' && f.is === 'changed') return `+ ${one('+')}`
  if (all.gone === 1 && all.added === 0 && one('-') !== '' && f.is === 'changed') return `− ${one('-')}`
  return f.is === 'added' ? `New, ${some(all.added, 'line')}` : f.is === 'deleted' ? `Deleted, ${some(all.gone, 'line')}` : much
}
