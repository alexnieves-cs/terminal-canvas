import { useCallback, useEffect, useState, type JSX } from 'react'
import { parseSealingState, sealingNotice, type SealingState } from '@shared/sealing-notice'
import { shellControl } from './shell-control'

/**
 * M894. The missing-key notice: the reopen notice's shape, in its slot, shown
 * only while main reports the data key `missing` (shared/sealing-notice.ts says
 * what that is and why nothing is minted by itself). Its one verb asks main;
 * main asks the person in its own dialog, and only that yes makes a new key.
 * Until then every credential keeps being refused, as before.
 *
 * Main's answer is read once at mount: the state cannot become `missing`
 * while the app runs, because the key file is only looked for at unlock. A
 * harness or a process with no sealing wired answers null, and this renders
 * nothing.
 */
export function SealingNotice(): JSX.Element | null {
  const [state, setState] = useState<SealingState | null>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => {
    const door = window.canvas?.sealing?.status
    if (typeof door !== 'function') return
    let live = true
    door().then((raw) => { if (live) setState(parseSealingState(raw)) }, () => { /* no answer, no claim */ })
    return () => { live = false }
  }, [])
  const startOver = useCallback(() => {
    const door = window.canvas?.sealing?.startOver
    if (typeof door !== 'function' || busy) return
    setBusy(true)
    door().then((r) => {
      setBusy(false)
      if (r === null || r.outcome === 'cancelled') return
      const next = parseSealingState(r.state)
      setState(next)
      setSaid(next === 'created' || next === 'unlocked'
        ? 'A new key is in place. Sign in again to each service; chats from now on are saved under it.'
        : 'The keychain did not make a new key, so nothing changed. Saved sign-ins are still refused.')
    }, () => {
      setBusy(false)
      setSaid('The keychain did not answer, so nothing changed.')
    })
  }, [busy])
  const notice = sealingNotice(state)
  if (notice === null && said === null) return null
  return (
    <aside className="reopen-notice" data-sealing-notice={state ?? ''} role="status" aria-label={notice?.kicker ?? 'Saved sign-ins'}>
      <span className="reopen-notice__kicker">{notice?.kicker ?? 'Saved sign-ins'}</span>
      {notice !== null && (
        <ul className="reopen-notice__lines">
          <li className="reopen-notice__line" data-reopen-problem="true">
            <span className="reopen-notice__text">{notice.line}</span>
            <span className="reopen-notice__verbs">
              <button type="button" className="rail-row__verb" data-sealing-start-over aria-label={notice.action} disabled={busy} {...shellControl(startOver)}>{notice.action}</button>
            </span>
          </li>
        </ul>
      )}
      {said !== null && <p className="reopen-notice__facts" data-sealing-said>{said}</p>}
      {said !== null && notice === null && (
        <button type="button" className="reopen-notice__ack" data-sealing-ack {...shellControl(() => setSaid(null))}>Got it</button>
      )}
    </aside>
  )
}
