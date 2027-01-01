/**
 * M1221. THE SHORT FORMS, MADE BY RULE. No model is asked: they cost nothing,
 * and they say only what is in the content, in its own words or as a count of
 * it. What is left out is counted, in `more`. Pure; `verify-one-depth-forms.cjs`.
 */
export const some = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/* ── Words ───────────────────────────────────────────────────────────────── */

export interface WordForms { line: string; /** Blocks of Markdown. */ blocks: string[]; /** How many of them the short form has. 0: there is nothing between one line and all of it. */ short: number; /** The line is the whole of it. */ whole: boolean; more: string }

const FENCE = /^\s*(```|~~~)/
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/
/** Markdown cut where a blank line ends something. A fence stays whole, and so does a list with air in it. */
export function blocksOf(text: string): string[] {
  const out: string[][] = []
  let open: string | null = null, gap = true
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (open === null && line.trim() === '') { gap = true; continue }
    const last = out[out.length - 1]
    const goesOn = last !== undefined && gap && open === null && (/^\s{2,}\S/.test(line) || ITEM.test(line)) && ITEM.test(last[0] ?? '')
    // A fence needs no blank line before it. One further in belongs to the item it is under.
    const opens = open === null && /^ {0,1}(?:`{3,}[^`]*|~{3,}.*)$/.test(line)
    // So does a heading, and what is right under one is not part of it.
    const heads = open === null && /^#{1,6}\s/.test(line)
    if (last === undefined || opens || heads || (gap && !goesOn)) out.push([line])
    else { if (gap) last.push(''); last.push(line) }
    gap = heads || (open === null && out[out.length - 1]?.length === 2 && /^(?:=+|-{2,})\s*$/.test(line))
    // Only a fence of its own kind, as long and with nothing after it, ends one: a longer one is there to hold a shorter.
    const [, fence, after = ''] = /^\s*(`{3,}|~{3,})(.*)$/.exec(line) ?? []
    if (fence === undefined) continue
    if (open === null) { if (fence[0] === '~' || !after.includes('`')) open = fence } else if (fence[0] === open[0] && fence.length >= open.length && after.trim() === '') { open = null; gap = true }
  }
  return out.map((b) => b.join('\n'))
}

/** What somebody reads, without the marks round it. Only what Markdown reads as a mark: `add_two` and `a * b` are what was written. */
export function bare(text: string): string {
  // What is in backticks is code: `src/**/*.ts` has no bold in it.
  const code: string[] = []
  return text.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, _marks, inside: string) => `\uE000${code.push(inside.trim()) - 1}\uE001`)
    .replace(/^\s*(?:#{1,6}|>)\s+/gm, '').replace(/^\s*\[!(\w)(\w*)\]/gm, (_, a: string, b: string) => `${a.toUpperCase()}${b.toLowerCase()}:`).replace(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|[\s(])([*_])(?=\S)([^*_]*\S)\2(?=$|[\s).,;:!?])/gm, '$1$3')
    .replace(/\uE000(\d+)\uE001/g, (_, i: string) => code[Number(i)] ?? '').replace(/\s+/g, ' ').trim()
}

const isCode = (b: string): boolean => FENCE.test(b)
const isHead = (b: string): boolean => (/^#{1,6}\s/.test(b) && !b.includes('\n')) || /^[^\n]+\n(?:=+|-{2,})\s*$/.test(b)
const RULED = /^\s*\|?\s*:?-{3,}[-:|\s]*\|[-:|\s]*$|^\s*\|\s*:?-{3,}:?\s*$/
/** What a block says beside a table or a comment in it, and beside what it quotes: those are somebody else's words. A note set off as a warning is its own. */
function said(b: string): string {
  // A quotation runs on without its mark until something else begins.
  let quoted = false
  const all = b.replace(/<!--[\s\S]*?-->/g, '').split('\n'), own = (l: string): boolean => { quoted = /^\s*>/.test(l) || (quoted && l.trim() !== '' && !ITEM.test(l)); return !quoted }
  const lines = /^\s*>\s*\[!\w+\]/.test(b) ? all : all.filter(own), at = lines.findIndex((l) => RULED.test(l))
  return (at < 1 ? lines : lines.filter((l, i) => i < at - 1 || (i > at && !l.includes('|')))).join('\n').trim()
}
const rowsIn = (b: string): number => { const lines = b.split('\n'), at = lines.findIndex((l) => RULED.test(l)); return at < 1 ? 0 : lines.filter((l, i) => i > at && l.includes('|')).length }
/** A rule or the settings at the top of a file: not something it says. */
const isMute = (b: string): boolean => /^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(b) || /^---\n[\s\S]*\n---\s*$/.test(b)
/** A fence still open has no last line of its own. */
const codeLines = (b: string): number => { const l = b.split('\n'); return Math.max(0, l.length - (l.length > 1 && FENCE.test(l[l.length - 1] ?? '') ? 2 : 1)) }
/** Its items at the left edge, each with the lines it runs on to and what is listed under it. */
function items(b: string): string[] {
  const out: string[] = []
  let under = 0, code = false
  for (const l of b.split('\n')) {
    if (FENCE.test(l)) { code = !code; continue }
    if (code) continue
    const text = l.replace(ITEM, '').replace(/^\s*\[ \]\s+/, 'To do: ').replace(/^\s*\[x\]\s+/i, 'Done: ').trim(), last = out.length - 1
    if (/^(?:[-*+]|\d+[.)])\s+/.test(l)) { out.push(text); under = 0 } else if (last < 0 || l.trim() === '') continue
    else if (ITEM.test(l)) { out[last] += `${under === 0 ? (/[:,;.!?]$/.test(out[last] ?? '') ? '' : ':') : ','} ${text}`; under += 1 } else out[last] += ` ${text}`
  }
  return out.map(bare)
}
const wordsIn = (b: string): number => bare(b).split(' ').filter((w) => w !== '').length

const headWords = (h: string): string => bare(h.replace(/\n[=-]+\s*$/, ''))
/** The first thing it says, in whole sentences. "Done." alone says nothing yet, so what follows goes with it. */
function firstWords(blocks: readonly string[]): string {
  const i = blocks.findIndex(speaks), head = headOver(blocks.slice(0, Math.max(0, i)))
  // "Not done" over "The login." is half of what was said. "Result" is not.
  return head === undefined ? wordsFrom(blocks) : `${headWords(head).replace(/[:.]$/, '').replace(/[^?!]$/, '$&:')} ${wordsFrom(blocks.slice(i))}`
}
const NAMES_NOTHING = /^(?:(?:the )?(?:results?|summary|overview|answer|outcome)|tl;?dr|what (?:i|we) (?:did|changed))[:.]?$/i
const levelOf = (h: string): number => /^#+/.exec(h)?.[0].length ?? (/=\s*$/.test(h) ? 1 : 2)
/** What it is said under. Past one that names nothing, only the one that is over that: the section before it is about something else. */
function headOver(before: readonly string[]): string | undefined {
  let under = Infinity
  for (const b of [...before].reverse()) {
    if (!isHead(b) || levelOf(b) >= under) continue
    if (!NAMES_NOTHING.test(headWords(b))) return b
    under = levelOf(b)
  }
  return undefined
}
const speaks = (b: string): boolean => !isCode(b) && !isHead(b) && !isMute(b) && said(b) !== ''
function wordsFrom(blocks: readonly string[]): string {
  if (blocks.length === 0) return ''
  const i = blocks.findIndex(speaks), b = i === -1 ? undefined : said(blocks[i] ?? '')
  if (b === undefined) { const h = blocks.find(isHead), n = blocks.filter(isCode).reduce((sum, c) => sum + codeLines(c), 0); const t = blocks.find((x) => rowsIn(x) > 0); return h !== undefined ? headWords(h) : t !== undefined ? `A table of ${some(rowsIn(t), 'row')}` : n > 0 ? some(n, 'line of code', 'lines of code') : bare(blocks.join(' ')) }
  if (ITEM.test(b)) { const all = items(b); return all.length > 1 ? `${all[0]} And ${all.length - 1} more.`.replace(/([^.!?:;,]) And/, '$1. And') : all[0] ?? bare(b) }
  const text = bare(b)
  const parts = text.split(/(?<!\b(?:e\.g|i\.e|vs|cf)\.)(?<=[.!?]["”’)]?)\s+(?=["“‘(]?[A-Z0-9])/)
  let line = parts.shift() ?? ''
  while (parts.length > 0 && line.length < 24 && line.length + (parts[0] ?? '').length < 140) line += ` ${parts.shift()}`
  const next = blocks[i + 1]
  if (/:$/.test(line) && parts.length === 0 && next !== undefined && ITEM.test(next)) {
    const all = items(next)
    if (all[0] !== undefined) return `${line} ${all[0]}${all.length > 1 ? `${/[.!?;,]$/.test(all[0]) ? '' : ','} and ${all.length - 1} more` : ''}`
  }
  // "Fixed." over "But it still fails." is not the news by itself.
  if (line.length < 24 && parts.length === 0 && !/:$/.test(line)) {
    const rest = blocks.slice(i + 1), at = rest.findIndex((x) => !isCode(x) && !isMute(x) && (isHead(x) || said(x) !== '')), head = rest[at]
    if (head !== undefined) {
      return `${line}${/[.!?]["”’)]?$/.test(line) ? '' : '.'} ${firstWords(rest.slice(at))}`
    }
  }
  return line
}

const SHORT_WORDS = 60
const SHORT_CODE = 8
/** An answer, a report, a finding: whatever somebody wrote. */
export function wordForms(text: string): WordForms {
  const blocks = blocksOf(text), line = firstWords(blocks)
  const whole = blocks.length <= 1 && bare(text) === line
  let words = 0, n = 0
  for (const b of blocks) {
    if (isCode(b) ? codeLines(b) > SHORT_CODE : n > 0 && !isHead(blocks[n - 1] ?? '') && words + wordsIn(b) > SHORT_WORDS) break
    words += isCode(b) ? codeLines(b) * 6 : wordsIn(b)
    n += 1
    if (words >= SHORT_WORDS) break
  }
  // A heading with nothing under it is a promise the short form does not keep.
  while (n > 0 && n < blocks.length && isHead(blocks[n - 1] ?? '')) n -= 1
  const rest = blocks.slice(n), left = rest.filter((b) => !isCode(b)).reduce((sum, b) => sum + wordsIn(b), 0), code = rest.filter(isCode).reduce((sum, b) => sum + codeLines(b), 0)
  const more = [left > 0 ? some(left, 'more word') : '', code > 0 ? some(code, left > 0 ? 'line of code' : 'more line of code', left > 0 ? 'lines of code' : 'more lines of code') : ''].filter((x) => x !== '').join(' and ')
  return { line, blocks, short: whole ? 0 : n, whole, more }
}

/* ── A command that ran ──────────────────────────────────────────────────── */

/** `waits`: for the person's yes. */
export type RunState = 'running' | 'done' | 'error' | 'no result' | 'waits'
export interface Stretch { from: number; lines: string[] }
export interface RunForms { /** Its own words, or how much it printed. */ line: string; /** They are its own words. */ quoted: boolean; lines: string[]; short: Stretch[]; more: string }

// Colours, and what else a terminal would act on and not draw.
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]/g
/** A line that says how it all came out, in the words of the test tools and compilers people use. */
const RESULT = [
  /^\W*(?:Tests?|Test Suites|Test Files|Suites)\b\W.*\b\d+ (?:passed|failed|skipped|total)/i,
  /^\W*\d[\d,]*(?:\s*\/\s*\d[\d,]*)? (?:tests? |checks? |specs? )?(?:passed|failed|passing|failing)(?=\s*(?:$|[,;|(.]|in\b|and\b|\d))/i,
  /^\W*\d+ examples?, \d+ failures?\b/, /\bTests run: \d+, Failures: \d+/, /^BUILD (?:FAILED|SUCCESS(?:FUL)?)\b/, /^=+ .*\b\d+ (?:passed|failed|errors?)\b.* =+$/, /^test result: /, /^(?:FAILED|OK) \(.*\)$/, /^\W*(?:pass \d+|(?:fail|cancelled) [1-9]\d*)$/,
  /^\W*(?:Errors\s+)?\d+ errors?(?=\W*$|,)/, /^\W*Found \d+ errors?\b/, /^\W*\d+ problems? \(/
]
/** "0 failed" is not a failure, whatever the case of its letters. */
const isBad = (l: string): boolean => /\b(?!0\b)\d[\d,]* (?:(?:tests?|checks?|specs?) )?(?:failed|failing|failures?\b|errors?\b)|\b(?:fail|cancelled) (?!0\b)\d+|\b(?:failures|errors): (?!0\b)\d/i.test(l) || /\bFAILED\b/.test(l)
const TROUBLE = /\b(?:\w*error|fatal|panic|\w*exception|cannot|could not|not found|denied|refused|no such|failed|failure)\b|^\s*(?:✗|✖|×|(?:--- )?FAIL\b|not ok\b)/i
/** A line that begins as one: it is taken before one that has a word like it somewhere. */
const PLAIN = /^\s*(?:(?:uncaught )?[\w.]*(?:error|exception|fatal|panic)\b[^:]{0,40}:|✗|✖|×|(?:--- )?FAIL\b|not ok\b)/i
/** The name of a test that passed is often the name of a trouble. */
const FINE = /^\s*(?:✓|√|✔|ok\b|PASS\b|--- PASS)|\bPASSED\b|^\W*(?:[Aa]ll|ALL)\b.*\bpassed\b(?! (?:to|by|into|as|through|via|for|from|on|is|are|was|were|must|should|have|has|in (?!\d)))(?!.*\b(?:but|(?<!\b(?:0|no|zero) )(?:errors?|fail\w*))\b)|\.\.\. ok$|^\s*=== /
/** Its command ended well all the same: it was piped, or another came after it. Only what no tool prints when all is well. */
const BROKE = /^\s*(?:(?:--- )?FAIL(?:ED)?\b(?!\W*0(?![\w.%-]))|not ok\b(?!.*# (?:TODO|SKIP)))|\berror TS\d+:/
/** And "0 errors" is none. */
const NONE = /\b(?:0|no) (?:errors?|failed|failures?|failing)\b/gi

const AROUND = 2, TAIL = 6, WHOLE = 8
export function runForms(output: string, state: RunState): RunForms {
  const lines = output.replace(ANSI, '').replace(/\r\n/g, '\n').split('\n').map((l) => l.slice(l.lastIndexOf('\r', l.length - 2) + 1).trimEnd())
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  const n = lines.length
  if (n === 0) return { line: state === 'waits' ? 'It has not run' : state === 'running' ? 'Nothing printed yet' : state === 'no result' ? 'Nothing came back' : 'It printed nothing', quoted: false, lines, short: [], more: '' }
  const results = lines.flatMap((l, i) => (RESULT.some((r) => r.test(l.trim())) ? [i] : []))
  // Its tests passed and it failed all the same: what passed is not the news.
  const bad = results.filter((i) => isBad(lines[i] ?? '')).pop(), broke = state === 'error' ? -1 : lines.findIndex((l) => BROKE.test(l))
  const result = bad ?? (state === 'error' || broke !== -1 ? undefined : results[results.length - 1])
  const plain = state === 'error' ? lines.findIndex((l) => PLAIN.test(l) && !FINE.test(l)) : -1
  const trouble = state !== 'error' ? broke : plain !== -1 ? plain : lines.findIndex((l) => !FINE.test(l) && TROUBLE.test(l.replace(NONE, '')))
  // Its last line, but never one that says all was well.
  let last: number | undefined
  if (state === 'error') for (let i = n - 1; i >= 0 && last === undefined; i -= 1) if ((lines[i] ?? '').trim() !== '' && !results.includes(i) && !FINE.test(lines[i] ?? '')) last = i
  const says = result ?? (trouble !== -1 ? trouble : state === 'error' ? last : n === 1 ? 0 : undefined)
  const line = says === undefined ? `Printed ${some(n, 'line')}` : (lines[says] ?? '').trim().replace(/^=+ | =+$/g, '')
  // Where it went wrong, and how it ended: the two places somebody looks.
  const want = new Set<number>()
  const add = (from: number, to: number): void => { for (let i = Math.max(0, from); i < Math.min(n, to); i += 1) want.add(i) }
  if (n <= WHOLE) add(0, n)
  else {
    if (trouble !== -1) { add(trouble - AROUND, trouble + TAIL); add(n - 3, n) } else add(n - TAIL, n)
    if (result !== undefined) add(result, result + 1)
  }
  const short: Stretch[] = []
  for (const i of [...want].sort((a, b) => a - b)) {
    const last = short[short.length - 1]
    if (last !== undefined && last.from + last.lines.length === i) last.lines.push(lines[i] ?? '')
    else short.push({ from: i, lines: [lines[i] ?? ''] })
  }
  return { line, quoted: says !== undefined, lines, short, more: want.size < n ? some(n - want.size, 'more line') : '' }
}

/* ── A plan ──────────────────────────────────────────────────────────────── */

export interface PlanStep { id: string; title: string; /** What is happening to it now, as a sentence of its own. */ says: string; is: 'done' | 'waiting' | 'under way' | 'to come' | 'dropped' }
export interface PlanForms<T> { line: string; short: T[]; more: string }
const PLAN_SHORT = 4
/** What needs you comes first, then what is under way. */
export function planForms<T extends PlanStep>(steps: readonly T[]): PlanForms<T> {
  const of = (is: PlanStep['is']): T[] => steps.filter((s) => s.is === is)
  const done = of('done'), need = of('waiting'), going = of('under way'), next = of('to come'), dropped = of('dropped')
  const all = steps.length - dropped.length
  if (all === 0) return { line: steps.length === 0 ? 'Nothing is planned' : 'All of it was dropped', short: [], more: steps.length === 0 ? '' : some(dropped.length, 'dropped task') }
  const now = need[0] ?? going[0] ?? next[0]
  const count = done.length === all ? (all === 1 ? 'Done' : `All ${all} done`) : `${done.length} of ${all} done`
  const news = need.length > 1 ? `${need.length} wait for you` : now === undefined ? '' : `${now.title}: ${now.says.replace(/[.\s]+$/, '')}`
  const short = [...need, ...going, ...next].slice(0, Math.max(PLAN_SHORT, need.length))
  const left = (list: readonly T[], words: string): string => { const n = list.filter((s) => !short.includes(s)).length; return n === 0 ? '' : `${n} ${words}` }
  return { line: news === '' ? count : `${count}. ${news}`, short, more: [left(going, 'more under way'), left(next, 'to come'), left(done, 'done'), left(dropped, 'dropped')].filter((x) => x !== '').join(', ') }
}
