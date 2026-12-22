import { useCallback, useEffect, useMemo, useState, type JSX } from 'react'
import type { PersistedWorkItem } from '@shared/work-items'
import type { ReviewHandoff } from '@shared/review-readiness'
import type { RunRow } from '@shared/run-ledger'
import { isTerminalPanel, type Panel } from '@renderer/panels/panels'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import { useLedgerRows, useReceipt } from '@renderer/decisions/useReceipt'
import { liveRules, setWaiting, useRules, type RulesRead } from './rules-store'

/**
 * M962. Asks main about each finished task, once per change of what it would
 * say. It decides nothing: the receipt is the page's own (`useReceipt`), the
 * judging and the merge are main's (`main/accept-rules.ts`), and with no rule
 * in force it reads nothing at all.
 *
 * It asks again when the receipt or the rules change, when the window comes
 * back to the front, and once a minute, because some of what stops a rule (an
 * agent in the lane, the branch the repository has checked out) changes with
 * no word to this window.
 */
const ASK_AGAIN_MS = 60_000

export interface RulesRunnerProps {
  panels: readonly Panel[]
  workItems: readonly PersistedWorkItem[]
  handoffOf(itemId: string): ReviewHandoff | undefined
  contextFor(itemId: string): ReviewTaskContext | undefined
  membersOf(item: PersistedWorkItem): readonly string[]
  /** Reads every lane again. */
  onRefresh(): void
  /** The card's own record of an accept, the same one the person's Accept writes. */
  onAccepted(itemId: string, merged: { into: string; sha: string; at: number }): void
}

export function RulesRunner(p: RulesRunnerProps): JSX.Element | null {
  const rules = useRules()
  const { workItems, onAccepted } = p
  // A merge main made and this window never wrote down: it was closed, or
  // reloaded, in between. The card says so as soon as the task is here.
  useEffect(() => {
    for (const use of rules.uses) {
      const item = workItems.find((w) => w.id === use.itemId)
      if (use.sha !== undefined && item !== undefined && item.merged === undefined) onAccepted(item.id, { into: use.into, sha: use.sha, at: use.at })
    }
  }, [rules.uses, workItems, onAccepted])
  return liveRules(rules).length === 0 ? null : <Asking {...p} rules={rules} />
}

function Asking(p: RulesRunnerProps & { rules: RulesRead }): JSX.Element {
  const [token, setToken] = useState(0)
  const { onRefresh } = p
  const refresh = useCallback((): void => { setToken((n) => n + 1); onRefresh() }, [onRefresh])
  useEffect(() => {
    const timer = setInterval(refresh, ASK_AGAIN_MS)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [refresh])
  const rows = useLedgerRows(p.panels.filter(isTerminalPanel).map((q) => q.rect.id), token)
  const ready = p.workItems.filter((w) => w.state !== 'done' && w.merged === undefined && w.pr === undefined && p.handoffOf(w.id)?.state === 'ready')
  return <>{ready.map((item) => <Ask key={item.id} item={item} page={p} rows={rows} token={token} refresh={refresh} />)}</>
}

function Ask({ item, page, rows, token, refresh }: { item: PersistedWorkItem; page: RulesRunnerProps & { rules: RulesRead }; rows: RunRow[] | null; token: number; refresh: () => void }): null {
  const context = page.contextFor(item.id)
  const { receipt } = useReceipt({ item, handoff: page.handoffOf(item.id), context, memberIds: page.membersOf(item), panels: page.panels, rows, token, onRefresh: refresh, withFiles: false })
  const said = useMemo(() => JSON.stringify([receipt, page.rules.rules, token]), [receipt, page.rules.rules, token])
  useEffect(() => {
    if (receipt.verdict !== 'ready' && receipt.verdict !== 'proven') { setWaiting(item.id, null); return }
    let live = true
    void window.canvas.rules.consider({ itemId: item.id, receipt }).then((r) => {
      // The merge happened whether or not this is still on screen.
      if (r.kind === 'accepted') page.onAccepted(item.id, { into: r.into, sha: r.sha, at: r.use.at })
      if (live) setWaiting(item.id, r.kind === 'waiting' ? r.reason : null)
    }, () => undefined)
    return () => { live = false }
  }, [said]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => setWaiting(item.id, null), [item.id])
  return null
}
