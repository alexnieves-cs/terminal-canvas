import { outward } from './outward'
import type { Receipt } from './receipt'

/**
 * M930. THE PROOF FILE — a receipt that leaves the app: an in-toto Statement
 * (https://in-toto.io/Statement/v1) whose one subject is a git TREE, so what
 * it says is about exact content and nothing else. docs/proof.md is the format
 * in words; this file is the only code that writes, reads or judges it, and
 * the app, `tc` and the GitHub Action all call it.
 *
 * It is a RECORD, NOT A SIGNATURE. Whoever made the file could have typed
 * every line of it, so:
 * - nothing here ever says "verified". A pass is "recorded as passing";
 * - `how: 'reran'` inside a file is a claim like any other. Only a program
 *   that ran the command itself may say so in its own voice;
 * - `verdict` is carried for a reader and never read back: `judgeProof`
 *   works from the checks, and a file calling itself proven gains nothing.
 *
 * Every string goes out through `outward`, field by field, and the count is
 * in the file. Every string comes in from a stranger: `plain` takes out the
 * characters that would rewrite a terminal or a log.
 *
 * Pure: no DOM, no React, no node. `verify:proof`.
 */
export const STATEMENT_TYPE = 'https://in-toto.io/Statement/v1'
export const PROOF_TYPE = 'https://github.com/alexnieves-cs/terminal-canvas/proof/v1'
/** Where a proof sits in a repository. One file per change; it does not describe itself. */
export const PROOF_DIR = '.proof'
export const PROOF_MAX_BYTES = 256 * 1024
const LIST_MAX = 200
const TEXT_MAX = 4000

export type ProofOutcome = 'passed' | 'failed' | 'unknown'

export interface ProofCheck {
  command: string
  outcome: ProofOutcome
  /** Who ran it, ACCORDING TO THE FILE. */
  how: 'witnessed' | 'reran'
  exitCode: number | null
  /** ISO 8601, UTC. */
  at: string
  /** False when it tested an earlier version than the subject. */
  onThisChange: boolean
}

export interface ProofPredicate {
  writtenBy: string
  writtenAt: string
  title: string
  asked: { brief?: string; criteria: { text: string; met: boolean }[] }
  /** The commit the counts are measured from. */
  base?: string
  changed: { files: number; added: number; removed: number; shared?: true } | null
  checks: ProofCheck[]
  agents: { name: string; tool: string; costUsd?: number }[]
  costUsd?: number
  costPartial?: true
  proven: string[]
  unproven: string[]
  verdict: Receipt['verdict']
  /** How many secrets were taken out of the text above. */
  redacted: number
}

export interface Proof {
  _type: typeof STATEMENT_TYPE
  subject: [{ name: string; digest: { gitTree: string } }]
  predicateType: typeof PROOF_TYPE
  predicate: ProofPredicate
}

const TREE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const VERDICTS: readonly Receipt['verdict'][] = ['proven', 'ready', 'unproven', 'failed', 'working', 'accepted']

/**
 * One line of a stranger's text, fit to print: control characters (ESC, CR, a
 * newline that would start a `::command::` in a CI log) become spaces, and the
 * invisible ones (bidi overrides, zero width) go.
 */
export function plain(s: string, max = 300): string {
  const line = s.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').replace(/\p{Cf}/gu, '').replace(/ {2,}/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/** `.proof/<name>.json` for a task's title or a branch. */
export function proofPath(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 60).replace(/-+$/, '')
  return `${PROOF_DIR}/${slug || 'change'}.json`
}

const iso = (ms: number): string => {
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString()
}

/** The receipt as a file about `tree`. Every string is scrubbed on the way, and the count is in the file. */
export function proofOf(receipt: Receipt, about: { tree: string; at: number; by: string }): Proof {
  let redacted = 0
  const out = (s: string): string => {
    const r = outward(s, 'a receipt')
    redacted += r.redacted
    return r.text.slice(0, TEXT_MAX)
  }
  const { asked } = receipt
  const predicate: Omit<ProofPredicate, 'redacted'> = {
    writtenBy: about.by,
    writtenAt: iso(about.at),
    title: out(receipt.title),
    asked: {
      ...(asked.brief === undefined ? {} : { brief: out(asked.brief) }),
      criteria: asked.criteria.slice(0, LIST_MAX).map((c) => ({ text: out(c.text), met: c.met }))
    },
    ...(receipt.change === undefined ? {} : { base: receipt.change.base }),
    changed: receipt.changed === null ? null : { ...receipt.changed },
    checks: receipt.checks.slice(0, LIST_MAX).map((c) => ({
      command: out(c.command),
      // Stale is `onThisChange: false`; running, not run and unknown are all "no result".
      outcome: c.exitCode === 0 ? 'passed' : typeof c.exitCode === 'number' || c.outcome === 'failed' ? 'failed' : 'unknown',
      how: c.how,
      exitCode: c.exitCode ?? null,
      at: iso(c.at),
      onThisChange: c.onThisChange
    })),
    agents: receipt.agents.slice(0, LIST_MAX).map((a) => ({ name: out(a.name), tool: out(a.tool), ...(a.costUsd === undefined ? {} : { costUsd: a.costUsd }) })),
    ...(receipt.costUsd === undefined ? {} : { costUsd: receipt.costUsd }),
    ...(receipt.costPartial === true ? { costPartial: true as const } : {}),
    proven: receipt.proven.slice(0, LIST_MAX).map(out),
    unproven: receipt.unproven.slice(0, LIST_MAX).map(out),
    verdict: receipt.verdict
  }
  return {
    _type: STATEMENT_TYPE,
    subject: [{ name: 'git tree', digest: { gitTree: about.tree } }],
    predicateType: PROOF_TYPE,
    predicate: { ...predicate, redacted }
  }
}

export const proofText = (proof: Proof): string => `${JSON.stringify(proof, null, 2)}\n`

export type ProofRead = { kind: 'ok'; proof: Proof } | { kind: 'bad'; why: string }

const rec = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

/**
 * A stranger's file. Unknown fields are ignored (in-toto's parsing rule), and
 * a known field of the wrong shape refuses the WHOLE file: a check dropped
 * quietly could be the one that failed.
 */
export function parseProof(text: string): ProofRead {
  const bad = (why: string): ProofRead => ({ kind: 'bad', why })
  if (text.length > PROOF_MAX_BYTES) return bad('it is larger than 256 KB')
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return bad('it is not JSON') }
  const top = rec(raw)
  if (top === null || top._type !== STATEMENT_TYPE) return bad('it is not an in-toto statement')
  if (top.predicateType !== PROOF_TYPE) return bad('it is a statement about something else, not a proof file')
  const subjects = top.subject
  const tree = Array.isArray(subjects) && subjects.length === 1 ? rec(rec(subjects[0])?.digest)?.gitTree : undefined
  if (typeof tree !== 'string' || !TREE.test(tree)) return bad('it does not name exactly one git tree')
  const p = rec(top.predicate)
  if (p === null) return bad('it has no contents')

  let wrong = ''
  const no = <T>(field: string, v: T): T => { wrong ||= field; return v }
  const str = (v: unknown, field: string): string => (typeof v === 'string' && v.length <= TEXT_MAX * 2 ? v : no(field, ''))
  const bool = (v: unknown, field: string): boolean => (typeof v === 'boolean' ? v : no(field, false))
  const num = (v: unknown, field: string): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : no(field, 0))
  const list = <T>(v: unknown, field: string, each: (r: unknown) => T): T[] => (Array.isArray(v) && v.length <= LIST_MAX ? v.map(each) : no(field, []))
  const obj = (v: unknown, field: string): Record<string, unknown> => rec(v) ?? no(field, {})
  const when = (v: unknown, field: string): string => (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : no(field, ''))

  const asked = obj(p.asked, 'asked')
  const changed = p.changed === null ? null : obj(p.changed, 'changed')
  const predicate: ProofPredicate = {
    writtenBy: str(p.writtenBy, 'writtenBy'),
    writtenAt: when(p.writtenAt, 'writtenAt'),
    title: str(p.title, 'title'),
    asked: {
      ...(asked.brief === undefined ? {} : { brief: str(asked.brief, 'asked.brief') }),
      criteria: list(asked.criteria, 'asked.criteria', (r) => { const c = obj(r, 'asked.criteria'); return { text: str(c.text, 'asked.criteria'), met: bool(c.met, 'asked.criteria') } })
    },
    ...(p.base === undefined ? {} : { base: typeof p.base === 'string' && TREE.test(p.base) ? p.base : no('base', '') }),
    changed: changed === null ? null : {
      files: num(changed.files, 'changed'), added: num(changed.added, 'changed'), removed: num(changed.removed, 'changed'),
      ...(changed.shared === true ? { shared: true as const } : {})
    },
    checks: list(p.checks, 'checks', (r) => {
      const c = obj(r, 'checks')
      return {
        command: str(c.command, 'checks.command'),
        outcome: c.outcome === 'passed' || c.outcome === 'failed' || c.outcome === 'unknown' ? c.outcome : no('checks.outcome', 'unknown'),
        how: c.how === 'witnessed' || c.how === 'reran' ? c.how : no('checks.how', 'witnessed'),
        exitCode: c.exitCode === null || Number.isInteger(c.exitCode) ? (c.exitCode as number | null) : no('checks.exitCode', null),
        at: when(c.at, 'checks.at'),
        onThisChange: bool(c.onThisChange, 'checks.onThisChange')
      }
    }),
    agents: list(p.agents, 'agents', (r) => { const a = obj(r, 'agents'); return { name: str(a.name, 'agents'), tool: str(a.tool, 'agents'), ...(a.costUsd === undefined ? {} : { costUsd: num(a.costUsd, 'agents') }) } }),
    ...(p.costUsd === undefined ? {} : { costUsd: num(p.costUsd, 'costUsd') }),
    ...(p.costPartial === true ? { costPartial: true as const } : {}),
    proven: list(p.proven, 'proven', (s) => str(s, 'proven')),
    unproven: list(p.unproven, 'unproven', (s) => str(s, 'unproven')),
    verdict: VERDICTS.includes(p.verdict as Receipt['verdict']) ? (p.verdict as Receipt['verdict']) : no('verdict', 'unproven'),
    redacted: num(p.redacted, 'redacted')
  }
  if (wrong !== '') return bad(`its "${wrong}" is missing or malformed`)
  return { kind: 'ok', proof: { _type: STATEMENT_TYPE, subject: [{ name: 'git tree', digest: { gitTree: tree } }], predicateType: PROOF_TYPE, predicate } }
}

export interface ProofJudgement {
  /**
   * `holds`     about this content, every recorded check passed, nothing listed as missing
   * `unproven`  about this content and nothing failed, but something is missing
   * `failed`    about this content, and a check failed
   * `stale`     about other content; whatever it says, it does not say it about this
   */
  verdict: 'holds' | 'unproven' | 'failed' | 'stale'
  holds: string[]
  failed: string[]
  stale: string[]
  unproven: string[]
}

/** What a file says about `tree`, the content in front of the reader. */
export function judgeProof(proof: Proof, tree: string): ProofJudgement {
  const p = proof.predicate
  const same = proof.subject[0].digest.gitTree === tree
  const out: ProofJudgement = { verdict: 'holds', holds: [], failed: [], stale: [], unproven: [] }
  for (const c of p.checks) {
    const cmd = plain(c.command, 160)
    const who = c.how === 'reran' ? 'the file says it was run again elsewhere' : 'witnessed by whoever wrote the file'
    // Both facts must agree: a "passed" beside exit 1, or beside no exit code, is not a pass.
    const passed = c.outcome === 'passed' && c.exitCode === 0
    if (!same || !c.onThisChange) out.stale.push(`${cmd}: ${passed ? 'passed' : 'ran'} on an earlier version`)
    else if (passed) out.holds.push(`${cmd}: passed (exit 0), ${who}`)
    else if (c.outcome === 'failed' || (c.exitCode !== null && c.exitCode !== 0)) out.failed.push(`${cmd}: failed (${c.exitCode === null ? 'no exit code' : `exit ${c.exitCode}`})`)
    else out.unproven.push(`${cmd}: ended with no result anyone read`)
  }
  for (const c of p.asked.criteria) {
    const text = plain(c.text, 160)
    if (!c.met) out.unproven.push(`asked for, not confirmed: ${text}`)
    else if (same) out.holds.push(`confirmed by a person, the file says: ${text}`)
    else out.stale.push(`confirmed on an earlier version: ${text}`)
  }
  for (const u of p.unproven) out.unproven.push(plain(u))
  if (same && !p.checks.some((c) => c.onThisChange)) out.unproven.push('no check is recorded on this version')
  out.unproven = [...new Set(out.unproven)]
  out.verdict = !same ? 'stale' : out.failed.length > 0 ? 'failed' : out.unproven.length > 0 || out.stale.length > 0 ? 'unproven' : 'holds'
  return out
}
export const forged: number = "this does not typecheck"
