import { readFileSync } from 'node:fs'
import { buildCrashReport, CRASH_REPORT_RECORDS, FEEDBACK_REPO, wellFormed, type CrashReportDraft, type CrashReportRecord } from '../shared/feedback'
import { scrubText, type ScrubPaths } from './telemetry'

/**
 * M872 (FB1). WHAT A CRASH REPORT IS DRAFTED FROM.
 *
 * `crash-guard.ts` writes one scrubbed JSON line per event to
 * `userData/crash-log.jsonl`. This reads the newest few back for the reopen
 * notice's "report this", and nothing else does. Three rules:
 *
 * - **Only the crashed run's records** (`after` <= at < `before`). The log holds
 *   up to 100 records from many runs: a force quit records nothing, and a
 *   reader without a lower bound would file last month's error, from another
 *   version, as the crash that just happened. A record this run wrote (a
 *   renderer reload a minute ago) is not it either.
 * - **Whole records or none.** A line cut off by the crash itself, or not a
 *   record at all, is skipped rather than half-read into a public draft.
 * - **The paths are scrubbed again, as read.** The record was scrubbed with
 *   the paths of the run that wrote it; a profile moved since (the fixture
 *   switch, a renamed home) would leave the old one in plain sight. The
 *   secrets count of this pass rides on the record, so the number the person
 *   is shown includes it.
 *
 * Never throws: a report that cannot be read is a report of no records, and
 * the draft says no error was recorded.
 */
export function readCrashRecords(file: string, opts: { after?: number; before: number; paths: ScrubPaths }): CrashReportRecord[] {
  let text = ''
  try { text = readFileSync(file, 'utf8') } catch { return [] }
  const out: CrashReportRecord[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    let raw: unknown
    try { raw = JSON.parse(line) } catch { continue }
    const r = parseRecord(raw)
    if (r === null || r.at >= opts.before || (opts.after !== undefined && r.at < opts.after)) continue
    const n = scrubText(r.name, opts.paths)
    const m = scrubText(r.message, opts.paths)
    const s = scrubText(r.stack, opts.paths)
    out.push({ ...r, name: n.text, message: m.text, stack: s.text, redactions: r.redactions + n.count + m.count + s.count })
  }
  return out.sort((a, b) => b.at - a.at).slice(0, CRASH_REPORT_RECORDS)
}

/** The kinds `crash-guard.ts` writes. Anything else is not one of its records. */
const KINDS = new Set(['uncaught-exception', 'unhandled-rejection', 'boot-failure', 'renderer-gone', 'child-gone'])
/** Above this a record's own count is not believed (a log anything could edit). */
const REDACTIONS_MAX = 999

/**
 * The fields that sit OUTSIDE the body's code fence (kind, phase, version) are
 * checked against what the guard writes, not scrubbed: they would otherwise be
 * markdown, a mention or a link in a public issue. The three inside the fence
 * are made well formed, because a cut by UTF-16 unit in the guard can leave
 * half an emoji, and `encodeURIComponent` throws on one.
 */
function parseRecord(raw: unknown): CrashReportRecord | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const str = (k: string): string | null => (typeof r[k] === 'string' ? wellFormed(r[k] as string) : null)
  const at = r.at
  const kind = str('kind'); const phase = str('phase'); const name = str('name'); const message = str('message'); const stack = str('stack'); const version = str('version')
  // A finite number can still be no date (-1e20), and toISOString throws on it.
  if (typeof at !== 'number' || !Number.isFinite(new Date(at).getTime())) return null
  if (kind === null || !KINDS.has(kind) || (phase !== 'boot' && phase !== 'running')) return null
  if (name === null || message === null || stack === null || version === null) return null
  const redactions = typeof r.redactions === 'number' && Number.isFinite(r.redactions) && r.redactions > 0 ? Math.min(REDACTIONS_MAX, Math.floor(r.redactions)) : 0
  return { at, kind, phase, name, message, stack, version: /^[0-9A-Za-z.+-]{1,40}$/.test(version) ? version : 'unknown', redactions }
}

/** The draft the renderer shows the count of and then opens. */
export function crashReportDraft(opts: { file: string; crashedRun: { since: number | null; at: number } | null; launchedAt: number; version: string; platform: string; paths: ScrubPaths }): CrashReportDraft {
  // No crash on record: no window, so no records. A marker from a build before
  // M872 has no `since`; its last write is the safe lower bound (it may miss an
  // earlier error of that run, and never takes one from another run).
  const after = opts.crashedRun === null ? opts.launchedAt : opts.crashedRun.since ?? opts.crashedRun.at
  return buildCrashReport(FEEDBACK_REPO, {
    version: opts.version,
    platform: opts.platform,
    records: readCrashRecords(opts.file, { after, before: opts.launchedAt, paths: opts.paths })
  })
}
