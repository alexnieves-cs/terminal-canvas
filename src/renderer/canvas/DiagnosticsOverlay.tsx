import { useEffect, useRef, useState, type JSX } from 'react'
import { buildDiagnosticsSnapshot, type DiagnosticsInput } from './diagnostics-model'
import type { DiagnosticsPreviewResult, DiagnosticsSnapshot } from '@shared/ipc-contract'
import { Close } from '@renderer/icons'

const DIAGNOSTICS_SAMPLE_MS = 2000

export interface DiagnosticsOverlayProps {
  open: boolean
  onClose: () => void
  /**
   * Everything the renderer already knows, read fresh on each tick — never
   * fed to `useSyncExternalStore` directly, per `registry.all()`'s own
   * caution. This overlay's own interval is the ONLY thing that reads it, and
   * it runs only while mounted, which is only while `open` — so this poll
   * costs nothing when the overlay is closed and never touches
   * `registry.version()`.
   */
  getRendererInput: () => Omit<DiagnosticsInput, 'ipcMessagesPerSecond'>
}

/**
 * Backlog #75: which invariant just broke, at a glance. Cmd-gated, rendered
 * only while open — unlike `CanvasHud`, which is an always-on status strip
 * with no toggle at all (see its own comment on why that is a DIFFERENT
 * design, not a lighter version of this one).
 */
export function DiagnosticsOverlay({ open, onClose, getRendererInput }: DiagnosticsOverlayProps): JSX.Element | null {
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null)
  const [exportResult, setExportResult] = useState<string | null>(null)
  const exportingRef = useRef(false)
  // M874 (FB3). What the export would write, shown first; null until asked.
  const [preview, setPreview] = useState<Extract<DiagnosticsPreviewResult, { ok: true }> | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const tick = (): void => {
      void window.canvas.diagnostics.sample().then((main) => {
        if (cancelled) return
        setSnapshot(buildDiagnosticsSnapshot({ ...getRendererInput(), ipcMessagesPerSecond: main.ipcMessagesPerSecond }))
      })
    }
    tick()
    const timer = window.setInterval(tick, DIAGNOSTICS_SAMPLE_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [open, getRendererInput])

  if (!open) return null

  // M874 (FB3). Two steps: the preview lists every file, its size and how
  // many secrets were replaced, and only "Write these files" writes, exactly
  // what was listed (main holds the preview; a fresh build could differ).
  const onReview = (): void => {
    if (!snapshot || exportingRef.current) return
    exportingRef.current = true
    setExportResult(null)
    void window.canvas.diagnostics.prepare(snapshot).then((result) => {
      exportingRef.current = false
      if (result.ok) setPreview(result)
      else setExportResult(`refused: ${result.reason}`)
    }, () => { exportingRef.current = false; setExportResult('refused: the export could not be prepared') })
  }
  const onWrite = (): void => {
    if (!preview || exportingRef.current) return
    exportingRef.current = true
    setExportResult('writing…')
    void window.canvas.diagnostics.export(preview.id).then((result) => {
      exportingRef.current = false
      setPreview(null)
      setExportResult(result.ok ? result.path : `refused: ${result.reason}`)
    }, () => { exportingRef.current = false; setExportResult('refused: the files could not be written') })
  }

  return (
    <div className="diagnostics-overlay" data-screen-control="" data-diagnostics-overlay>
      <div className="diagnostics-overlay__header">
        <span>Diagnostics</span>
        <button type="button" className="diagnostics-overlay__close icon-button" onClick={onClose} aria-label="Close">
          <Close />
        </button>
      </div>
      {!snapshot ? (
        <div className="diagnostics-overlay__note">reading…</div>
      ) : (
        <>
          <div className="diagnostics-overlay__row">
            <span>backend</span>
            <span>{snapshot.backend ? `${snapshot.backend.kind} (${snapshot.backend.reason})` : '—'}</span>
          </div>
          <div className="diagnostics-overlay__row">
            <span>live / budget</span>
            <span>
              {snapshot.liveCount} / {snapshot.budget}
              {snapshot.heldCount > 0 ? ` · ${snapshot.heldCount} held` : ''}
            </span>
          </div>
          <div className="diagnostics-overlay__row">
            <span>ipc rate</span>
            <span>{snapshot.ipcMessagesPerSecond === null ? '—' : `${snapshot.ipcMessagesPerSecond}/s`}</span>
          </div>
          <table className="diagnostics-overlay__table">
            <thead>
              <tr>
                <th>panel</th>
                <th>tier</th>
                <th>dormant</th>
                <th>spawned</th>
                <th>status</th>
                <th>pid</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.sessions.map((s) => (
                <tr key={s.id}>
                  <td>{s.id}</td>
                  <td>{s.tier}</td>
                  <td>{s.dormant ? 'yes' : ''}</td>
                  <td>{s.spawned ? 'yes' : ''}</td>
                  <td>{s.status}</td>
                  <td>{s.pid ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {preview && (
            <div className="diagnostics-overlay__preview" data-diagnostics-preview>
              <div className="diagnostics-overlay__note">These files would be written, and nothing else. Nothing is sent anywhere.</div>
              <ul className="diagnostics-overlay__files">
                {preview.files.map((f) => (
                  <li key={f.name} data-diagnostics-file={f.name} data-redacted={f.redacted}>
                    <details>
                      <summary>
                        <span className="diagnostics-overlay__file-name">{f.name}</span>
                        <span className="diagnostics-overlay__file-facts">
                          {formatBytes(f.bytes)} · {f.redacted === 0 ? 'nothing replaced' : `${f.redacted} ${f.redacted === 1 ? 'secret' : 'secrets'} replaced`}
                        </span>
                      </summary>
                      <div className="diagnostics-overlay__note">{f.note}</div>
                      <pre className="diagnostics-overlay__file-text">{f.text}</pre>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="diagnostics-overlay__footer">
            {preview ? (
              <>
                <button type="button" onClick={onWrite} data-diagnostics-write>
                  Write these files
                </button>
                <button type="button" onClick={() => setPreview(null)} data-diagnostics-cancel>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" onClick={onReview} data-diagnostics-review>
                Export diagnostics
              </button>
            )}
            {exportResult && <span className="diagnostics-overlay__export-result">{exportResult}</span>}
          </div>
        </>
      )}
    </div>
  )
}

/** A size a person reads: bytes under a kilobyte, then one decimal. */
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}
