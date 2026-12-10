import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DiagnosticsExportResult, DiagnosticsPreviewResult, DiagnosticsSnapshot } from '../shared/ipc-contract'
import { writeFileAtomic } from './atomic-file'
import { scrubText, type ScrubPaths } from './telemetry'

/**
 * Backlog #75's export half. The renderer has already assembled and scrubbed
 * the whole bundle (diagnostics-model.ts's own comment states what it leaves
 * out and why); this module's only job is writing it to disk, the same split
 * credential-store.ts draws between "who decides what's safe" and "who writes
 * the file" — main never re-reads session state to build the export, so
 * there is exactly one place a maintainer bundle's shape is decided.
 *
 * `dir` and `now` are injected, the same trade layout-store.ts's `filePath`
 * and credential-store.ts's `filePath`/`crypto` make, so this is drivable
 * under plain node with no Electron and no real userData directory in
 * earshot.
 */
export interface DiagnosticsExportDeps {
  dir: string
  now?: () => Date
}

function timestampFor(date: Date): string {
  // Colon-free and millisecond-free: a filename, not an ISO string a shell
  // would need to quote — the same care `main/tmux-args.ts`'s `pane-died`
  // hook and `main/file-write.ts`'s temp names both take with paths this app
  // writes itself.
  return date.toISOString().replace(/[:.]/g, '-')
}

/**
 * M874 (FB3). THE EXPORT SHOWS WHAT IS IN IT BEFORE IT IS WRITTEN.
 *
 * A bundle is now a FOLDER of named files, built once by `preview` and shown
 * to the person (each file, its size, how many secrets were replaced, and its
 * text), and `write` takes that preview's id and writes exactly those bytes.
 * Never a second build at write time: a crash record that arrived between the
 * two would be in the file and in nobody's sight.
 *
 * - `diagnostics.json` is the renderer's snapshot, which has no room for a
 *   command, a cwd or an environment (diagnostics-model.ts). It is scrubbed
 *   anyway, as text, for the one free-text field it does carry: the backend's
 *   `reason`, which can name a path.
 * - `crash-log.jsonl` is the newest crash records `crash-guard.ts` kept, the
 *   file a maintainer asks for first. Each line was scrubbed when written, by
 *   the scrubber of the build that wrote it; it is scrubbed again here, and a
 *   line that is not a whole JSON record (cut off by the crash) is left out.
 *
 * Both passes are telemetry's `scrubText` (the data folder and home replaced,
 * then `redactSecrets`), so the caller list of `redactSecrets` is unchanged.
 */
export interface DiagnosticsFile {
  name: string
  text: string
  bytes: number
  /** Secrets replaced in this file by this export. */
  redacted: number
  /** One line on what the file is. */
  note: string
}

export function buildDiagnosticsBundle(snapshot: DiagnosticsSnapshot, opts: { crashLog: string | null; paths: ScrubPaths }): DiagnosticsFile[] {
  const file = (name: string, raw: string, redacted: number, note: string): DiagnosticsFile =>
    ({ name, text: raw, bytes: Buffer.byteLength(raw, 'utf8'), redacted, note })
  const snap = scrubText(JSON.stringify(snapshot, null, 2), opts.paths)
  const out = [file('diagnostics.json', snap.text, snap.count, 'The canvas: sessions, tiers, the backend and the IPC rate')]
  if (opts.crashLog !== null) {
    const lines: string[] = []
    let count = 0
    for (const line of opts.crashLog.split('\n')) {
      if (line.trim() === '') continue
      try { JSON.parse(line) } catch { continue }
      const s = scrubText(line, opts.paths)
      lines.push(s.text)
      count += s.count
    }
    if (lines.length > 0) out.push(file('crash-log.jsonl', `${lines.join('\n')}\n`, count, `${lines.length} crash record${lines.length === 1 ? '' : 's'} this Mac kept`))
  }
  return out
}

export interface DiagnosticsExports {
  prepare(snapshot: DiagnosticsSnapshot): DiagnosticsPreviewResult
  write(previewId: string): DiagnosticsExportResult
}

export function createDiagnosticsExports(deps: DiagnosticsExportDeps & { crashLogFile?: string; paths?: () => ScrubPaths; mintId?: () => string }): DiagnosticsExports {
  // ONE preview is held: the overlay shows one at a time, and an id from an
  // older preview is refused rather than writing what is no longer on screen.
  let held: { id: string; files: DiagnosticsFile[] } | null = null
  let n = 0
  const mint = deps.mintId ?? (() => `p${Date.now().toString(36)}-${(n += 1)}`)
  return {
    prepare(snapshot) {
      let crashLog: string | null = null
      if (deps.crashLogFile !== undefined) { try { crashLog = readFileSync(deps.crashLogFile, 'utf8') } catch { /* no log yet */ } }
      let paths: ScrubPaths = { userData: '', home: '' }
      try { if (deps.paths) paths = deps.paths() } catch { /* secrets are still scrubbed */ }
      const files = buildDiagnosticsBundle(snapshot, { crashLog, paths })
      held = { id: mint(), files }
      return { ok: true, id: held.id, files: files.map((f) => ({ ...f })) }
    },
    write(previewId) {
      if (held === null || held.id !== previewId) return { ok: false, reason: 'that preview is no longer the one on screen; review the export again' }
      const { files } = held
      held = null
      try {
        const folder = join(deps.dir, `diagnostics-${timestampFor((deps.now ?? (() => new Date()))())}`)
        mkdirSync(folder, { recursive: true })
        for (const f of files) writeFileAtomic(join(folder, f.name), f.text, { mode: 0o600 })
        return { ok: true, path: folder }
      } catch (error) {
        // The payload is scrubbed, so a filesystem error's own message (a
        // path, a permission denial) is safe to surface verbatim.
        const message = error instanceof Error ? error.message : 'could not write the diagnostics files'
        return { ok: false, reason: message }
      }
    }
  }
}
