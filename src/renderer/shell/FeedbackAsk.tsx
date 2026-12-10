import { type JSX, useEffect, useRef, useState } from 'react'
import { FEEDBACK_ASK, FEEDBACK_ASK_KEY, shouldAsk } from '@shared/feedback-ask'

/**
 * M875 (FB6). The ask itself: a small region in the corner, never a dialog.
 * It takes no focus, holds nothing shut and goes on either answer.
 */
export function FeedbackAsk({ onPrepare, onClose }: { onPrepare: () => void; onClose: () => void }): JSX.Element {
  return (
    <section className="feedback-ask" data-feedback-ask="" role="region" aria-label="Feedback">
      <p className="feedback-ask__sentence">{FEEDBACK_ASK.sentence}<small>{FEEDBACK_ASK.hint}</small></p>
      <div className="feedback-ask__actions">
        <button type="button" className="rd-onboard__custom" data-feedback-ask-go="" title="Open the feedback draft: you read it and send it yourself" onClick={() => { onPrepare(); onClose() }}>{FEEDBACK_ASK.go}</button>
        <button type="button" className="rd-onboard__skip" data-feedback-ask-no="" title="Close this; it will not ask again" onClick={onClose}>{FEEDBACK_ASK.no}</button>
      </div>
    </section>
  )
}

/**
 * The host: decides when (feedback-ask.ts says why it reads the mark's time)
 * and records the ask the moment it shows. Hidden while setup or the merged
 * view owns the screen; it waits and shows when they close.
 */
export function FeedbackAskHost({ items, hidden, onPrepare }: {
  items: ReadonlyArray<{ reviewed?: { at: number } }>
  hidden: boolean
  onPrepare: () => void
}): JSX.Element | null {
  const openedAt = useRef(Date.now())
  const [asked] = useState(() => { try { return window.localStorage.getItem(FEEDBACK_ASK_KEY) !== null } catch { return true } })
  const [showing, setShowing] = useState(false)
  const due = !hidden && !showing && shouldAsk(items, openedAt.current, asked)
  useEffect(() => {
    if (!due) return
    // Recorded as it shows, not when answered: an ignored ask is still an ask.
    try { window.localStorage.setItem(FEEDBACK_ASK_KEY, '1') } catch { /* storage refused: no ask rather than a second one */ return }
    setShowing(true)
  }, [due])
  const [closed, setClosed] = useState(false)
  if (!showing || closed || hidden) return null
  return <FeedbackAsk onPrepare={onPrepare} onClose={() => setClosed(true)} />
}
