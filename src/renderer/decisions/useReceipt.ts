import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReviewFile } from '@shared/review'
import type { RunRow } from '@shared/run-ledger'
import type { PersistedWorkItem } from '@shared/work-items'
import type { ReviewHandoff } from '@shared/review-readiness'
import { sameReviewIdentity } from '@shared/review-identity'
import type { CheckRecord } from '@shared/check-evidence'
import { receiptOf, type Receipt, type ReceiptAgent } from '@shared/receipt'
import { BACKENDS, backendOf } from '@shared/agent-backends'
import { isChatPanel, type Panel } from '@renderer/panels/panels'
import { panelName } from '@renderer/palette/panel-name'
import { getChat, useChatsVersion } from '@renderer/chat/chat-store'
import { useLaneChecks, type LaneWatcher } from '@renderer/checks/useLaneChecks'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'

/**
 * M911. The reads behind one receipt, and nothing decided here: `receiptOf`
 * is the only author of what a receipt says, over the same handoff the card
 * was judged against, the same ledger rows the review reads, and the costs
 * the agents' own CLIs reported.
 *
 * The FILE LIST is a second read of the same lane, so it is shown only while
 * its identity is the handoff's. A list that moved on would put files beside a
 * button that accepts something else; the hook asks for a re-read instead.
 */
const LEDGER_ROWS_PER_PANEL = 200
const NO_WATCHERS: readonly LaneWatcher[] = []

export interface ReceiptRead {
  receipt: Receipt
  checks: CheckRecord[] | null
  /** Null until read, and while it does not describe the change on the receipt. */
  files: ReviewFile[] | null
  refresh: () => void
}

/** The chats that worked on a task and what each one's own CLI reported spending. */
export function receiptAgents(panels: readonly Panel[], item: Pick<PersistedWorkItem, 'panelId'>, memberIds: readonly string[], sharedIds: readonly string[] = []): ReceiptAgent[] {
  return panels.filter(isChatPanel)
    .filter((p) => p.rect.id === item.panelId || memberIds.includes(p.rect.id) || sharedIds.includes(p.rect.id))
    .map((p) => {
      const chat = getChat(p.rect.id)
      // One conversation, one number. Spent on several pieces, it is not this one's cost.
      const cost = sharedIds.includes(p.rect.id) ? undefined : chat.snapshot?.costUsd ?? chat.meta?.costUsd
      return { name: panelName(p), tool: BACKENDS[backendOf(p.chat)].label, ...(cost === undefined ? {} : { costUsd: cost }) }
    })
}

/**
 * The ledger rows every receipt on the page is judged from, read ONCE for the
 * page: the list shows a verdict per finished task, and a read per task per
 * terminal would be hundreds of calls for one glance.
 */
export function useLedgerRows(ids: readonly string[], token: number): RunRow[] | null {
  const key = ids.join(' ')
  const [rows, setRows] = useState<RunRow[] | null>(null)
  useEffect(() => {
    let live = true
    void Promise.allSettled(ids.map((id) => window.canvas.ledger.list(id, LEDGER_ROWS_PER_PANEL))).then((settled) => {
      // Every read failing is "not read", never "nothing ran": `null` keeps the receipt saying so.
      if (!live) return
      setRows(settled.length > 0 && settled.every((r) => r.status === 'rejected') ? null : settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])))
    })
    return () => { live = false }
  }, [key, token]) // eslint-disable-line react-hooks/exhaustive-deps
  return rows
}

export function useReceipt(input: {
  item: PersistedWorkItem
  handoff: ReviewHandoff | undefined
  context: ReviewTaskContext | undefined
  memberIds: readonly string[]
  /** M1141. Conversations that also did other work: named, and never counted as this task's cost. */
  sharedIds?: readonly string[]
  /** M1141. Who worked on it with nothing to read a cost from. Named, so what the others spent never reads as all of it. */
  unpriced?: readonly ReceiptAgent[]
  panels: readonly Panel[]
  rows: RunRow[] | null
  /** The page's re-read, so the rows and the change are read again together. */
  token: number
  onRefresh: () => void
  /** The list wants a verdict, not a file list. */
  withFiles?: boolean
}): ReceiptRead {
  const { item, handoff, context, memberIds, sharedIds, unpriced, panels, rows, token, onRefresh: refreshPage, withFiles = true } = input
  const onRefresh = context?.onRefresh
  const refresh = useCallback((): void => { refreshPage(); onRefresh?.() }, [onRefresh, refreshPage])

  const lanePath = context === undefined || context.lanePath === '' ? undefined : context.lanePath
  const checks = useLaneChecks(lanePath === undefined ? null : rows, lanePath, context?.watchers ?? NO_WATCHERS, token)

  const change = handoff?.changes?.identity
  const [listed, setListed] = useState<{ content: string; files: ReviewFile[] } | null>(null)
  useEffect(() => {
    if (!withFiles || lanePath === undefined || change === undefined) { setListed(null); return }
    let live = true
    void window.canvas.review.at({ subjectId: item.panelId ?? item.id, repoRoot: lanePath, baselineSha: change.base, label: item.title }).then((r) => {
      if (!live) return
      if (r.kind !== 'changes' && r.kind !== 'shared') { setListed(null); return }
      if (r.identity !== undefined && !sameReviewIdentity(r.identity, change)) { onRefresh?.(); return }
      setListed({ content: change.content, files: r.files })
    }, () => { if (live) setListed(null) })
    return () => { live = false }
  }, [lanePath, change?.base, change?.content, token]) // eslint-disable-line react-hooks/exhaustive-deps

  const chatsVersion = useChatsVersion()
  const agents = useMemo(() => receiptAgents(panels, item, memberIds, sharedIds), [panels, item.panelId, memberIds.join(' '), sharedIds?.join(' '), chatsVersion]) // eslint-disable-line react-hooks/exhaustive-deps

  const receipt = useMemo(() => receiptOf({ item, ...(handoff === undefined ? {} : { handoff }), checks, agents: [...agents, ...(unpriced ?? [])] }), [item, handoff, checks, agents, unpriced])
  return { receipt, checks, files: listed !== null && listed.content === change?.content ? listed.files : null, refresh }
}
