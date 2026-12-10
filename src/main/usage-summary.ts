import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEventLog, summarizeEvents, type EventRecord } from '../shared/event-log'
import { usageSummaryLines, type UsageSummaryResult } from '../shared/feedback'

/**
 * M876 (FB7). The usage log's summary, for the feedback sheet to SHOW. Main
 * reads the files because only main may read the data folder; the renderer
 * shows the lines beside an unticked box, and only a person's tick puts them
 * in a draft (`buildFeedback`'s `usage`). Nothing here sends anything.
 *
 * The same window as `npm run event-report`'s default: the last 30 days,
 * which is also the log's retention, by the files' date names and then by
 * each record's own time. Plain node, so `verify:file usage-summary.*` runs it.
 */
export const USAGE_SUMMARY_DAYS = 30

export function readUsageSummary(deps: { dir: string; enabled: () => boolean; now?: () => number }): UsageSummaryResult {
  if (!deps.enabled()) return { kind: 'off' }
  if (!existsSync(deps.dir)) return { kind: 'empty' }
  const sinceMs = (deps.now ?? Date.now)() - USAGE_SUMMARY_DAYS * 86_400_000
  const d = new Date(sinceMs)
  const pad = (n: number): string => String(n).padStart(2, '0')
  const since = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const records: EventRecord[] = []
  let names: string[]
  try { names = readdirSync(deps.dir).sort() } catch { return { kind: 'empty' } }
  for (const name of names) {
    const m = /^(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name)
    if (m === null || m[1]! < since) continue
    let text: string
    try { text = readFileSync(join(deps.dir, name), 'utf8') } catch { continue }
    for (const r of parseEventLog(text).records) if (r.t >= sinceMs) records.push(r)
  }
  if (records.length === 0) return { kind: 'empty' }
  return { kind: 'ready', lines: usageSummaryLines(summarizeEvents(records)) }
}
