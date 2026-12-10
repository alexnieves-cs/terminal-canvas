import { readFileSync } from 'node:fs'
import { buildCrashReport, CRASH_REPORT_RECORDS, FEEDBACK_REPO, type CrashReportDraft, type CrashReportRecord } from '../shared/feedback'
import { scrubText, type ScrubPaths } from './telemetry'

/**
 * M872 (FB1). WHAT A CRASH REPORT IS DRAFTED FROM.
 *
 * `crash-guard.ts` writes one scrubbed JSON line per event to
 * `userData/crash-log.jsonl`. This reads the newest few back for the reopen
 * notice's "report this", and nothing else does. Three rules:
 *
 * - **Only records written before this launch.** The crash being reported is
 *   the previous run's; a record this run wrote (a renderer reload a minute
 *   ago) is a different story and would be filed under the wrong title.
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
export function readCrashRecords(file: string, opts: { before: number; paths: ScrubPaths }): CrashReportRecord[] {
  let text = ''
  try { text = readFileSync(file, 'utf8') } catch { return [] }
  const out: CrashReportRecord[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    let raw: unknown
    try { raw = JSON.parse(line) } catch { continue }
    const r = parseRecord(raw)
    if (r === null || r.at >= opts.before) continue
    const n = scrubText(r.name, opts.paths)
    const m = scrubText(r.message, opts.paths)
    const s = scrubText(r.stack, opts.paths)
    out.push({ ...r, name: n.text, message: m.text, stack: s.text, redactions: r.redactions + n.count + m.count + s.count })
  }
  return out.sort((a, b) => b.at - a.at).slice(0, CRASH_REPORT_RECORDS)
}

function parseRecord(raw: unknown): CrashReportRecord | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const str = (k: string): string | null => (typeof r[k] === 'string' ? (r[k] as string) : null)
  const at = r.at
  const kind = str('kind'); const phase = str('phase'); const name = str('name'); const message = str('message'); const stack = str('stack'); const version = str('version')
  if (typeof at !== 'number' || !Number.isFinite(at)) return null
  if (kind === null || phase === null || name === null || message === null || stack === null || version === null) return null
  const redactions = typeof r.redactions === 'number' && Number.isFinite(r.redactions) && r.redactions > 0 ? Math.floor(r.redactions) : 0
  return { at, kind, phase, name, message, stack, version, redactions }
}

/** The draft the renderer shows the count of and then opens. */
export function crashReportDraft(opts: { file: string; launchedAt: number; version: string; platform: string; paths: ScrubPaths }): CrashReportDraft {
  return buildCrashReport(FEEDBACK_REPO, {
    version: opts.version,
    platform: opts.platform,
    records: readCrashRecords(opts.file, { before: opts.launchedAt, paths: opts.paths })
  })
}
