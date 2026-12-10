import { type JSX, useEffect, useState } from 'react'
import { type Notice, noticeFor } from '@shared/update-notice'
import { type UpdateState, beginUpdateCheck, getUpdateState, setUpdateResult } from './update-store'

/** The version the person set aside with Not now; a newer one shows again. */
const DISMISSED_KEY = 'tc.update.dismissed'

/**
 * M883 (IN3). THE ONE UPDATE NOTICE. Before this, a newer version showed as a
 * link in the zoom bar AND a line under the launcher, and both only opened the
 * release page, where a person still had to pick the right DMG for their chip.
 * Now there is one notice with one action: the DMG for this Mac (main picked it
 * from `process.arch`), or the release page when the release has none. The
 * brew line sits under it for people who installed with Homebrew.
 *
 * A region, never a dialog: it takes no focus and holds nothing shut. Not now
 * sets it aside for this version only, so the next release is heard.
 */
export function UpdateNotice({ notice, onAction, onCopyBrew, onDismiss }: {
  notice: Notice
  onAction: () => void
  onCopyBrew: () => void
  onDismiss: () => void
}): JSX.Element {
  return (
    <section className="update-notice" data-update-notice={notice.version} role="region" aria-label={notice.title}>
      <p className="update-notice__title">{notice.title}</p>
      {notice.notes.length > 0 && (
        <ul className="update-notice__notes">
          {notice.notes.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      )}
      <div className="update-notice__actions">
        <button type="button" className="rd-onboard__continue" data-update-action="" title={notice.action.url} onClick={onAction}>{notice.action.label}</button>
        <button type="button" className="rd-onboard__skip" data-update-dismiss="" title="Hide this notice until the next version" onClick={onDismiss}>Not now</button>
      </div>
      <p className="update-notice__brew">
        <span>Installed with Homebrew?</span>
        <code>{notice.brew}</code>
        <button type="button" className="rd-onboard__custom" data-update-copy-brew="" aria-label="Copy the Homebrew upgrade line" title="Copy the Homebrew upgrade line" onClick={onCopyBrew}>Copy</button>
      </p>
    </section>
  )
}

/**
 * The notice's host: runs the launch-time check and owns "Not now".
 *
 * The check moved here from `useShellReads` (M123) for one reason: it now
 * WAITS for setup. A fresh install used to ask GitHub before the person had
 * seen the setup card, which asks whether they want that at all (M883). So
 * `ready` is "setup is done or was skipped": the first launch asks nothing
 * until the card is answered, and every later launch asks once, when the
 * setting is on. The answer goes to the shared store (update-store.ts), which
 * the palette's rows read too.
 */
export function UpdateNoticeHost({ ready, state }: { ready: boolean; state: UpdateState }): JSX.Element | null {
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try { return window.localStorage.getItem(DISMISSED_KEY) } catch { return null }
  })
  useEffect(() => {
    if (!ready) return
    let live = true
    void window.canvas.settings.list().then((rows) => {
      if (!live) return
      const row = rows.find((r) => r.id === 'update.checkOnLaunch')
      if (row === undefined || row.value !== true) return
      if (getUpdateState().checking || getUpdateState().result !== null) return
      beginUpdateCheck()
      void window.canvas.update.check().then((result) => { setUpdateResult(result) })
        .catch((e: unknown) => { setUpdateResult({ kind: 'could-not-check', reason: e instanceof Error ? e.message : 'the update check did not answer' }) })
    }).catch(() => {})
    return () => { live = false }
  }, [ready])
  const notice = noticeFor(state.result, dismissed)
  if (!ready || notice === null) return null
  return (
    <UpdateNotice
      notice={notice}
      onAction={() => { void window.canvas.links.open({ panelId: '', target: notice.action.url }) }}
      onCopyBrew={() => { void navigator.clipboard.writeText(notice.brew).catch(() => {}) }}
      onDismiss={() => {
        try { window.localStorage.setItem(DISMISSED_KEY, notice.version) } catch { /* it returns next launch */ }
        setDismissed(notice.version)
      }}
    />
  )
}
