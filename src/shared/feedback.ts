import { redactSecrets } from './redact'
import { formatDuration, toolClass, type EventSummary } from './event-log'

/**
 * M190. FEEDBACK IS A DRAFT, NEVER A SUBMISSION.
 *
 * This app posts nothing: it builds an issue body from facts it already has,
 * scrubs it, and opens the repository's `issues/new` in the person's own
 * browser through the ONE `link:open` door. They read it, edit it, and send it
 * themselves — or close the tab. No credential is read (the store keeps its
 * three pinned readers), no broker call is made, and nothing here knows how to
 * talk to GitHub at all.
 *
 * What travels is chosen by TYPE: the version, the platform, the engine
 * readiness WORDS, and the panel kinds as COUNTS. There is nowhere in this
 * shape for a path, a command, a transcript or a token — the same structural
 * refusal the diagnostics bundle makes.
 *
 * Pure: no DOM, no node. Plain-node checked in `verify:file feedback.1`.
 */

/** A URL a browser will accept; past this the body is cut WITH a line saying so. */
export const FEEDBACK_URL_MAX = 6000

/**
 * The repository the draft is opened against. A CONSTANT rather than a read of
 * `package.json` at runtime: the packaged app's `package.json` is inside the
 * asar and the update check already learned that lesson (`repoOf`), and a
 * feedback door that silently pointed at nothing would look like it worked.
 */
export const FEEDBACK_REPO = 'alexnieves-cs/terminal-canvas'

export interface FeedbackFacts {
  version: string
  platform: string
  /** One row per engine: its name and one of `installed` / `missing` / `unanswered`. */
  engines: { name: string; state: string }[]
  /** Panel kinds as counts — never a title, never a path. */
  kinds: { kind: string; count: number }[]
  /** What the person typed. */
  says: string
  /**
   * M876 (FB7). The usage summary's lines (`usageSummaryLines`), present ONLY
   * when the person ticked the box on the feedback sheet, after reading them
   * there in full. No verb door passes this: an agent line or a workflow node
   * reaches `prepareFeedback(says)`, which has no way to name it.
   */
  usage?: string[]
}

export interface FeedbackDraft {
  title: string
  body: string
  url: string
  redacted: number
  truncated: boolean
}

export function buildFeedback(repo: string, facts: FeedbackFacts): FeedbackDraft {
  const said = facts.says.trim()
  const { text: saidClean, count: saidCount } = redactSecrets(said === '' ? '' : said)
  const engines = facts.engines.map((e) => `- ${e.name}: ${e.state}`).join('\n') || '- (none reported)'
  const kinds = facts.kinds.filter((k) => k.count > 0).map((k) => `${k.count} ${k.kind}`).join(', ') || 'nothing open'
  const rawBody = [
    saidClean === '' ? '_Say what happened, and what you expected instead._' : saidClean,
    '',
    '---',
    `**Version** ${facts.version} · **Platform** ${facts.platform}`,
    '',
    '**Engines**',
    engines,
    '',
    `**On the canvas** ${kinds}`,
    ...(facts.usage !== undefined && facts.usage.length > 0
      ? ['', '**Usage summary** (from the usage log on this Mac, added because the box was ticked)', ...facts.usage.map((line) => `- ${line}`)]
      : []),
    '',
    '_This draft was prepared by the app and scrubbed of anything that looked like a secret. Nothing has been sent: read it, change it, and submit it yourself, or close this tab._'
  ].join('\n')
  const { text: body, count } = redactSecrets(rawBody)
  const title = saidClean === '' ? 'Feedback' : `Feedback: ${saidClean.split('\n')[0]?.slice(0, 60) ?? ''}`
  return fitDraft(repo, title, body, count + saidCount)
}

/**
 * The issue link, cut to fit when it must. A cut that is SAID: a body silently
 * truncated at a byte boundary is a report missing the half the person cared
 * about, with nothing on screen to say so.
 */
function fitDraft(repo: string, rawTitle: string, rawBody: string, redacted: number): FeedbackDraft {
  // `encodeURIComponent` THROWS on half a surrogate pair, which any cut by
  // UTF-16 unit can leave (the title's slice, the loop's slice below, a
  // record the crash guard cut): made well formed here, every cut included.
  const title = wellFormed(rawTitle)
  const body = wellFormed(rawBody)
  const base = `https://github.com/${repo}/issues/new`
  const full = `${base}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`
  if (full.length <= FEEDBACK_URL_MAX) return { title, body, url: full, redacted, truncated: false }
  // M190's critic (10). The cut is MEASURED against the built url, not
  // guessed from the unencoded length: one CJK or emoji character encodes to
  // nine or twelve, so an arithmetic estimate can report `truncated` for a
  // draft that still does not fit.
  const tail = '\n\n_(this draft was cut to fit in a link; paste the rest in yourself)_'
  let room = body.length
  let cutBody = body
  let url = full
  while (url.length > FEEDBACK_URL_MAX && room > 100) {
    room = Math.floor(room * 0.8)
    cutBody = wellFormed(`${body.slice(0, room)}${tail}`)
    url = `${base}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(cutBody)}`
  }
  return { title, body: cutBody, url, redacted, truncated: true }
}

/**
 * M876 (FB7). THE USAGE SUMMARY A FEEDBACK DRAFT CAN CARRY.
 *
 * The usage log (M701, `telemetry.localEventLog`) is the person's own record
 * on their own Mac. A feedback draft may carry a SUMMARY of it, and only when
 * the person ticks a box beside these exact lines. What is here is chosen by
 * TYPE, like the rest of the draft: counts, durations, the log's own tool
 * classes (`toolClass`: a built-in tool's name, `mcp` or `other`) and panel
 * kinds. A panel id, a day's date and a time of day never appear: the log
 * keeps panel ids to pair records, and they stay on the Mac with it.
 *
 * Keys are filtered again here, though the log's reader already validates
 * them: a summary is a door, and a door checks what it carries itself. A
 * tool key goes through `toolClass` AGAIN (the critic's finding): the reader
 * keeps any string, so a hand-edited or older file could carry an MCP
 * server's name, and only the writer's own rule reduces it to `mcp`.
 */
export function usageSummaryLines(s: EventSummary): string[] {
  const n = s.needsYou
  const word = /^[A-Za-z][A-Za-z0-9-]{0,31}$/
  const counted = (rec: Record<string, number>): string =>
    Object.entries(rec).filter(([k, v]) => word.test(k) && Number.isSafeInteger(v) && v > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([k, v]) => `${k} ${v}`).join(', ')
  const wait = (w: { count: number; medianMs: number | null; p90Ms: number | null }): string =>
    w.count === 0 ? 'none' : `${w.count}, median ${formatDuration(w.medianMs)}, slowest tenth ${formatDuration(w.p90Ms)}`
  const pct = (x: number | null): string => (x === null ? 'n/a' : `${Math.round(x * 100)}%`)
  const lines = [
    `Days logged: ${s.days}, app sessions: ${s.sessions}`,
    `Time in the app: ${formatDuration(s.runningMs)}, of it in front: ${formatDuration(s.focusedMs)}`,
    `Switches to another app: ${s.switches}${s.switchesPerFocusedHour === null ? '' : ` (${s.switchesPerFocusedHour.toFixed(1)} an hour in front)`}`,
    `Times an agent needed you: ${n.total}; answered: ${wait(n.answered)}`,
    `Answered while in the app: ${wait(n.answeredWhileIn)}; while away: ${wait(n.answeredWhileAway)}`,
    `Share of waiting spent away from the app: ${pct(n.awayShareOfWait)}; the panel closed first: ${n.ended}; the ask was withdrawn: ${n.dropped}; still waiting at quit: ${n.open}; allowed automatically: ${n.autoAllowed}`,
    `A chat's turn ending to your next message: ${wait(s.nextInstruction)}`
  ]
  const classed: Record<string, number> = {}
  for (const [k, v] of Object.entries(n.byTool)) { const c = toolClass(k); classed[c] = (classed[c] ?? 0) + v }
  const tools = counted(classed)
  if (tools !== '') lines.push(`Asks by tool: ${tools}`)
  const peak = counted(s.panels.peak)
  if (peak !== '') lines.push(`Most panels open at once: ${s.panels.peakTotal} (${peak})`)
  if (s.capped > 0) lines.push(`Days the log hit its size cap: ${s.capped}`)
  return lines
}

/** Lone surrogates become U+FFFD, so the string can be encoded into a URL. */
export function wellFormed(s: string): string {
  return s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD')
}

/**
 * M872 (FB1). A CRASH REPORT WITHOUT A SERVER.
 *
 * The maintainers have no crash address (`telemetry.ts`'s `PROJECT_DSN` is
 * empty), so a crash is reported the way feedback is: a DRAFT issue in the
 * person's own browser, opened through `link:open`, which they read and
 * submit themselves. What it holds is the newest records `crash-guard.ts`
 * wrote on this Mac, each already scrubbed when it was written.
 *
 * Scrubbed AGAIN here, as one body, for two reasons that each fail silently:
 * a record written by an older version predates any scrubber rule added
 * since, and a record on disk is a file anything could have appended to. The
 * count the person is shown is both halves: what was replaced when the
 * records were written (`redactions`, kept on each) and what is replaced now.
 *
 * What travels is chosen by TYPE, like `buildFeedback`: the version, the
 * platform, and each record's kind, phase, time, error name, message and
 * stack. Never a layout, a panel title, a command or a transcript.
 */
export interface CrashReportRecord {
  at: number
  kind: string
  phase: string
  name: string
  message: string
  stack: string
  version: string
  /** Secrets the scrubber replaced when the record was written. */
  redactions: number
}

export interface CrashReportInput {
  version: string
  platform: string
  /** Newest first. Past `CRASH_REPORT_RECORDS` the rest are left out. */
  records: readonly CrashReportRecord[]
}

export interface CrashReportDraft extends FeedbackDraft {
  /** How many crash records the body holds. */
  records: number
  /** Of `redacted`, how many were replaced when the records were written. */
  recordedRedacted: number
  /** M873. `crashFingerprint` of the newest record; null with no record. */
  fingerprint: string | null
}

/** Frames a fingerprint is taken from: the top of the stack is what broke. */
const FINGERPRINT_FRAMES = 3

/**
 * M873 (FB2). WHAT broke, as eight hex characters, so two reports of one crash
 * can be found as one (`.github/scripts/crash-duplicates.cjs` matches the
 * `[crash xxxxxxxx]` the title ends in).
 *
 * Taken from the record's kind, the error's name, and the top frames reduced
 * to a function name and a file NAME. Everything that differs between two
 * people hitting the same bug is left out on purpose, because any one of them
 * would make every report unique and the duplicate link would never fire:
 * the message (it quotes ids, counts and paths), the folders a file sits in
 * (a home folder, an install location), and line and column numbers (they
 * move with every build). With no frame at all, the message stands in with its
 * digits blanked, so a stackless rejection still groups by its words.
 *
 * FNV-1a, 32 bits, rather than a crypto hash: this module also runs in the
 * renderer, where `node:crypto` does not exist, and the fingerprint only has to
 * tell crashes apart, not resist anyone.
 */
export function crashFingerprint(r: Pick<CrashReportRecord, 'kind' | 'name' | 'message' | 'stack'>): string {
  const frames: string[] = []
  for (const line of r.stack.split('\n')) {
    const m = /^\s*at\s+(?:(.+?)\s+\()?(.*?)\)?\s*$/.exec(line)
    if (m === null) continue
    const fn = (m[1] ?? '').trim()
    const where = (m[2] ?? '').replace(/:\d+(?::\d+)?$/, '')
    const file = where.split(/[\\/]/).pop() ?? ''
    frames.push(`${fn}@${file}`)
    if (frames.length === FINGERPRINT_FRAMES) break
  }
  const what = frames.length > 0 ? frames.join('|') : r.message.replace(/\d+/g, '#').trim().slice(0, 200)
  let h = 0x811c9dc5
  for (const ch of `${r.kind}|${r.name}|${what}`) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** A report is evidence for one crash, not the log: the newest few records. */
export const CRASH_REPORT_RECORDS = 3
/** Frames kept per stack; the top of a stack is where the line is found. */
const CRASH_STACK_LINES = 12

/** A fence inside a record would end the code block early and turn the rest into markdown. */
const unfenced = (s: string): string => s.replace(/```/g, "'''")

export function buildCrashReport(repo: string, input: CrashReportInput): CrashReportDraft {
  const records = input.records.slice(0, CRASH_REPORT_RECORDS)
  const kept = records.reduce((n, r) => n + (Number.isFinite(r.redactions) && r.redactions > 0 ? r.redactions : 0), 0)
  const blocks = records.map((r) => {
    const when = Number.isFinite(r.at) ? new Date(r.at).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : 'at an unknown time'
    const stack = r.stack.split('\n').slice(0, CRASH_STACK_LINES).join('\n')
    return [
      `**${r.kind}** (${r.phase}) · ${when}${r.version !== input.version ? ` · version ${r.version}` : ''}`,
      '',
      '```',
      unfenced(`${r.name}: ${r.message}`),
      ...(stack === '' ? [] : [unfenced(stack)]),
      '```'
    ].join('\n')
  })
  const rawBody = [
    '_Say what you were doing when it closed, if you remember._',
    '',
    '---',
    `**Version** ${input.version} · **Platform** ${input.platform}`,
    '',
    '**What the app recorded** (newest first, on this Mac)',
    '',
    blocks.length === 0
      ? '_No error was recorded. The app stopped without throwing one: it was force-quit, ran out of memory, or the Mac lost power or restarted._'
      : blocks.join('\n\n'),
    '',
    '_This draft was prepared by the app and scrubbed of anything that looked like a secret. Nothing has been sent: read it, change it, and submit it yourself, or close this tab._'
  ].join('\n')
  const { text: body, count } = redactSecrets(rawBody)
  const first = records[0]
  const fingerprint = first === undefined ? null : crashFingerprint(first)
  // The fingerprint goes on the END of the title, after the cut: a title cut
  // to length must never lose the one part the duplicate workflow reads.
  const title = first === undefined
    ? 'Crash: the app closed unexpectedly'
    : `Crash: ${redactSecrets(`${first.name}: ${first.message.split('\n')[0] ?? ''}`).text.slice(0, 80)} [crash ${fingerprint}]`
  // And in the body as a comment, which survives a person retitling the issue.
  // FIRST in the body, so the cut that fits a long body into a link (which
  // takes from the end) can never take it.
  const marked = fingerprint === null ? body : `<!-- crash-fingerprint: ${fingerprint} -->\n${body}`
  return { ...fitDraft(repo, title, marked, kept + count), records: records.length, recordedRedacted: kept, fingerprint }
}

/**
 * What the person reads BEFORE the draft opens: how many records go, and how
 * many secrets were replaced. Said even when the count is zero, because "no
 * count shown" and "nothing found" look the same otherwise.
 */
export function crashReportSentence(d: CrashReportDraft): string {
  const what = d.records === 0
    ? 'No error was recorded for that crash, so the draft holds only the version and platform.'
    : `The draft holds the ${d.records === 1 ? 'one crash record' : `${d.records} newest crash records`} this Mac kept.`
  // The two halves are named apart: the recorded count covers each whole
  // record, and the draft keeps only the top of each stack, so a person told
  // one number would be told about lines the draft does not hold.
  const now = d.redacted - d.recordedRedacted
  const split = d.recordedRedacted > 0 && now > 0
    ? ` (${d.recordedRedacted} when the errors were recorded, ${now} now)`
    : d.recordedRedacted > 0 ? ' when the errors were recorded' : ''
  const secrets = d.redacted === 0
    ? 'Nothing looked like a secret.'
    : `${d.redacted} ${d.redacted === 1 ? 'secret was' : 'secrets were'} replaced with ${d.redacted === 1 ? 'a placeholder' : 'placeholders'}${split}.`
  return `${what} ${secrets}${d.truncated ? ' It was cut to fit in a link.' : ''} Nothing is sent: GitHub opens a draft you read and submit yourself.`
}

/**
 * M876 (FB7). What main answers when the feedback sheet asks for the usage
 * summary: `off` while the usage log is off (files from before it was turned
 * off are not read: off means off), `empty` when it is on and holds nothing
 * this version can read, else the lines, exactly as they would be attached.
 */
export type UsageSummaryResult =
  | { kind: 'off' }
  | { kind: 'empty' }
  | { kind: 'ready'; lines: string[] }
