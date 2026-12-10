import { useEffect, useState, type JSX } from 'react'
import type { UsageSummaryResult } from '@shared/feedback'
import { Close } from '@renderer/icons'

export interface FeedbackSheetModel {
  open: boolean
  close: () => void
  /** The draft, opened in the browser. `usage` only when the box was ticked. */
  submit: (says: string, usage?: string[]) => Promise<{ kind: 'ran'; note?: string } | { kind: 'refused'; reason: string }>
}

/**
 * M876 (FB7). THE PERSON'S FEEDBACK DOOR, WITH AN OPT-IN USAGE SUMMARY.
 *
 * What the person typed, and one box: "Add a summary of my usage log". The
 * lines that box would add are SHOWN IN FULL before it is ticked, read fresh
 * from main (`session.usageSummary`), and the box starts unticked every time
 * the sheet opens. The draft carries the lines the person saw, not a fresh
 * read: what was shown is what travels.
 *
 * When the usage log is off, or empty, the box is disabled and says why. The
 * verb door (`feedback`, an agent line or a workflow node) never reaches this
 * sheet and has no argument that could name the summary.
 */
export function FeedbackSheet({ model }: { model: FeedbackSheetModel }): JSX.Element | null {
  const { open, close, submit } = model
  const [says, setSays] = useState('')
  const [usage, setUsage] = useState<UsageSummaryResult | null>(null)
  const [ticked, setTicked] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    // Every opening starts over: unticked, and the summary read again, so a
    // tick never outlives the lines it was given for. What was typed stays
    // until a draft opens, so closing by mistake loses nothing.
    setTicked(false)
    setResult(null)
    setUsage(null)
    let live = true
    void window.canvas.session.usageSummary().then((u) => { if (live) setUsage(u) }, () => { if (live) setUsage({ kind: 'off' }) })
    return () => { live = false }
  }, [open])

  if (!open) return null
  const lines = usage !== null && usage.kind === 'ready' ? usage.lines : null
  const onOpen = (): void => {
    if (busy) return
    setBusy(true)
    void submit(says, ticked && lines !== null ? lines : undefined).then((r) => {
      setBusy(false)
      if (r.kind === 'refused') { setResult(`Not opened: ${r.reason}`); return }
      setSays('')
      close()
    }, () => { setBusy(false); setResult('Not opened: the draft could not be prepared') })
  }

  return (
    <div className="feedback-sheet" role="dialog" aria-label="Prepare feedback" data-screen-control="" data-feedback-sheet>
      <div className="feedback-sheet__header">
        <span>Prepare feedback</span>
        <button type="button" className="feedback-sheet__close icon-button" onClick={close} aria-label="Close"><Close /></button>
      </div>
      <textarea
        className="feedback-sheet__says"
        data-feedback-says
        placeholder="What happened, and what you expected instead"
        value={says}
        onChange={(e) => setSays(e.target.value)}
        rows={4}
      />
      <label className="feedback-sheet__usage" data-feedback-usage={usage === null ? 'reading' : usage.kind}>
        <input
          type="checkbox"
          data-feedback-usage-box
          checked={ticked && lines !== null}
          disabled={lines === null}
          onChange={(e) => setTicked(e.target.checked)}
        />
        <span>Add a summary of my usage log</span>
      </label>
      {usage === null && <div className="feedback-sheet__note">reading the usage log…</div>}
      {usage !== null && usage.kind === 'off' && (
        <div className="feedback-sheet__note">The usage log is off, so there is nothing to add. Settings ▸ Privacy &amp; export ▸ Keep a usage log on this Mac.</div>
      )}
      {usage !== null && usage.kind === 'empty' && (
        <div className="feedback-sheet__note">The usage log is on but holds nothing from the last 30 days yet.</div>
      )}
      {lines !== null && (
        <div className="feedback-sheet__summary" data-feedback-usage-lines>
          <div className="feedback-sheet__note">Exactly these lines are added if you tick the box. Counts and times only: no names, paths, commands or dates.</div>
          <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
      )}
      <div className="feedback-sheet__note">The draft opens in your browser. Nothing is sent: you read it and submit it yourself.</div>
      {result !== null && <div className="feedback-sheet__note" role="status" data-feedback-result>{result}</div>}
      <div className="feedback-sheet__actions">
        <button type="button" className="feedback-sheet__open" data-feedback-open disabled={busy} onClick={onOpen}>Open the draft</button>
        <button type="button" className="feedback-sheet__cancel" onClick={close}>Cancel</button>
      </div>
    </div>
  )
}
