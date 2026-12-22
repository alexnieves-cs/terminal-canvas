import { outward } from '../shared/outward'
import { judgeProof, plain, type Proof } from '../shared/proof'

/**
 * M931. What the GitHub Action decides, with no process and no git: the list
 * the base branch keeps, and one verdict from what was rerun here and what a
 * proof file claims.
 *
 * ONE DIRECTION OF TRUST. A pull request's file can only ever make the answer
 * WORSE. A pass comes from a command on the BASE branch's list that this
 * machine ran and that is still defined as the base branch defines it; what
 * the file says is compared and shown, and is "only witnessed" at best. Bad
 * news is taken from anyone: nobody forges their own failure.
 */
export const CHECKS_FILE = '.github/proof-checks.json'

export interface TrustedCheck { run: string; minutes: number }
export interface TrustedList {
  setup: string[]
  checks: TrustedCheck[]
  /** `path`, or `path#a.b` for one value in a JSON file: what decides what a check MEANS. */
  definedBy: string[]
}

const DEFAULT_MINUTES = 30
const rec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const command = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= 2000

export function parseTrusted(text: string): { kind: 'ok'; list: TrustedList } | { kind: 'bad'; why: string } {
  const bad = (why: string): { kind: 'bad'; why: string } => ({ kind: 'bad', why })
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return bad('it is not JSON') }
  if (!rec(raw) || raw.v !== 1) return bad('it needs "v": 1')
  // A misspelled key would quietly drop a rule, so nothing unknown gets by.
  const odd = Object.keys(raw).find((k) => !['v', 'setup', 'checks', 'definedBy'].includes(k))
  if (odd !== undefined) return bad(`it has a key this does not know: ${plain(odd, 40)}`)
  const { setup = [], checks, definedBy = [] } = raw
  if (!Array.isArray(setup) || !setup.every(command)) return bad('"setup" must be a list of commands')
  if (!Array.isArray(checks) || checks.length === 0) return bad('"checks" must list at least one check')
  const out: TrustedCheck[] = []
  for (const c of checks) {
    if (!rec(c) || !command(c.run)) return bad('each check needs a "run" command')
    const minutes = c.minutes ?? DEFAULT_MINUTES
    if (typeof minutes !== 'number' || !(minutes > 0 && minutes <= 350)) return bad('"minutes" must be between 1 and 350')
    out.push({ run: c.run, minutes })
  }
  if (!Array.isArray(definedBy) || !definedBy.every((d) => typeof d === 'string' && d !== '' && !d.startsWith('/') && !d.startsWith('-') && !d.split('#')[0]!.split('/').includes('..'))) return bad('"definedBy" must list paths inside the repository')
  return { kind: 'ok', list: { setup, checks: out, definedBy: definedBy as string[] } }
}

/** The value at `a.b` in a JSON file, as text to compare. Undefined when it is not there; a file that will not parse is its own answer. */
export function jsonAt(text: string | undefined, pointer: string): string | undefined {
  if (text === undefined) return undefined
  let v: unknown
  try { v = JSON.parse(text) } catch { return 'not JSON' }
  for (const key of pointer.split('.')) {
    if (!rec(v) || !Object.prototype.hasOwnProperty.call(v, key)) return undefined
    v = v[key]
  }
  return JSON.stringify(v)
}

export interface Rerun {
  run: string
  /** Null when it never ran, was killed or timed out; `why` says which. */
  exitCode: number | null
  why?: string
  at: number
}

/** One file in the pull request. `tree` is the head commit's tree without that file. */
export type Submitted = { path: string } & ({ proof: Proof; tree: string } | { bad: string })

export interface DecideInput {
  reruns: readonly Rerun[]
  /** `definedBy` entries that differ from the base branch. */
  altered: readonly string[]
  files: readonly Submitted[]
  requireProof: boolean
  /** The pull request edits the list itself. */
  listChanged: boolean
}

export interface Decision {
  pass: boolean
  /** Ran here, from the base branch's list. */
  reran: { command: string; ran: boolean; result: string; claim: string }[]
  /** Only the file says so. */
  witnessed: { command: string; says: string }[]
  /** Why it does not pass; empty exactly when it does. */
  reasons: string[]
  notes: string[]
}

const same = (a: string, b: string): boolean => a.trim().replace(/\s+/g, ' ') === b.trim().replace(/\s+/g, ' ')

export function decide(input: DecideInput): Decision {
  const reasons: string[] = []
  const notes: string[] = []
  const witnessed: Decision['witnessed'] = []
  const claims: { command: string; passed: boolean }[] = []
  let current = 0
  for (const f of input.files) {
    const name = plain(f.path, 100)
    if ('bad' in f) { reasons.push(`${name} is not a proof file this can read: ${plain(f.bad)}`); continue }
    const j = judgeProof(f.proof, f.tree)
    if (j.verdict === 'stale') { notes.push(`${name} is stale: it is about other content, so nothing in it was used`); continue }
    current += 1
    for (const c of f.proof.predicate.checks) {
      if (!c.onThisChange) { witnessed.push({ command: c.command, says: 'ran on an earlier version' }); continue }
      const passed = c.outcome === 'passed' && c.exitCode === 0
      const failed = !passed && (c.outcome === 'failed' || c.exitCode !== null)
      if (input.reruns.some((r) => same(r.run, c.command))) { if (passed || failed) claims.push({ command: c.command, passed }); continue }
      witnessed.push({ command: c.command, says: passed ? 'passed' : failed ? 'failed' : 'no result' })
      if (failed) reasons.push(`${name} itself records a failed check: ${plain(c.command, 120)}`)
    }
    for (const u of j.unproven) notes.push(`${name} lists as unproven: ${u}`)
  }

  const reran = input.reruns.map((r) => {
    const passed = r.exitCode === 0
    const mine = claims.filter((c) => same(c.command, r.run))
    const result = passed ? 'passed (exit 0)' : r.exitCode === null ? `no result: ${r.why ?? 'it did not finish'}` : `failed (exit ${r.exitCode})`
    const claim = current === 0 ? 'no current proof file' : mine.length === 0 ? 'the file does not mention it' : mine.every((c) => c.passed === passed) ? 'the file agrees' : `the file said it ${passed ? 'failed' : 'passed'}`
    if (!passed) reasons.push(`${plain(r.run, 120)}: ${result}${r.exitCode === null ? '' : ' when run here'}${mine.some((c) => c.passed) ? ', though the file says it passed' : ''}`)
    return { command: r.run, ran: r.exitCode !== null, result, claim }
  })
  if (input.reruns.length === 0) reasons.push('nothing was run here, so nothing is proven')
  if (input.altered.length > 0) reasons.push(`what the checks do is not what the base branch says they do: ${input.altered.map((a) => plain(a, 80)).join(', ')} differ${input.altered.length === 1 ? 's' : ''}. A person has to read that change; if the branch is only behind, update it`)
  if (input.requireProof && current === 0) reasons.push('no proof file about this exact content came with the change')
  else if (input.files.length === 0) notes.push('no proof file came with this change; the checks were run anyway')
  if (input.listChanged) notes.push(`this change edits ${CHECKS_FILE}. The base branch's copy was used`)
  return { pass: reasons.length === 0, reran, witnessed, reasons, notes }
}

/**
 * One table cell or list item of a stranger's text: no markup, no link, no
 * mention, no row break. Through the outward gate FIRST: a summary can be
 * public, and an escaped `ghp_` no longer looks like a token to the scrubber.
 */
const cell = (s: string): string => plain(outward(s, 'the proof summary').text, 200).replace(/[&<>`*_[\]()|\\@#!~:.]/g, (c) => `&#${c.codePointAt(0)};`)

/** The job summary, as Markdown. Every word that is not this file's own goes through `cell`. */
export function summaryOf(d: Decision, about: { head: string; tree: string }): string {
  const table = (head: string[], rows: string[][]): string => `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n')}\n`
  const list = (title: string, xs: readonly string[]): string => (xs.length === 0 ? '' : `\n**${title}**\n\n${xs.map((x) => `- ${cell(x)}`).join('\n')}\n`)
  return `### ${d.pass ? 'Proven here' : 'Not proven'}\n\n` +
    `${d.pass ? 'Every check on the base branch\'s list was run again on this exact change, and passed.' : 'This change did not earn a pass.'}\n` +
    list('Why', d.reasons) +
    (d.reran.length === 0 ? '' : `\n**On this machine**, from the base branch's list\n\n${table(['Check', 'Result', 'Compared with the proof file'], d.reran.map((r) => [r.command, r.result, r.claim]))}`) +
    (d.witnessed.length === 0 ? '' : `\n**Only witnessed**: the proof file says so, and nothing here checked it\n\n${table(['Check', 'The file says'], d.witnessed.map((w) => [w.command, w.says]))}`) +
    list('Notes', d.notes) +
    `\nCommit ${cell(about.head.slice(0, 12))}, tree ${cell(about.tree.slice(0, 12))}.\n`
}
