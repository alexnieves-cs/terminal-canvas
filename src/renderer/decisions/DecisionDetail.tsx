import { useEffect, useMemo, useRef, useState, type JSX, type MutableRefObject } from 'react'
import { checkWords } from '@shared/check-evidence'
import { latestChecks } from '@shared/receipt'
import type { PersistedWorkItem } from '@shared/work-items'
import type { ReviewHandoff } from '@shared/review-readiness'
import { openComments } from '@shared/review-comments'
import type { RunRow } from '@shared/run-ledger'
import { outward } from '@shared/outward'
import { PLAN_TOOL } from '@shared/transcript'
import type { Panel } from '@renderer/panels/panels'
import { ApprovalDetail } from '@renderer/shell/ApprovalDetail'
import type { QueueDecision } from '@renderer/shell/task-queue'
import { shellControl } from '@renderer/shell/shell-control'
import { useFailingLastLines } from '@renderer/review/TaskReviewPanel'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import { RuleNote } from '@renderer/rules/RuleNote'
import { ReceiptView } from './ReceiptView'
import { useReceipt } from './useReceipt'
import { useDecisionAccept } from './useDecisionAccept'
import { useLanePublish } from '@renderer/review/useLanePublish'
import { prBody } from '@shared/task-flow'
import { acceptOffer, sendBackMessage, verdictWords, type DecisionRow } from './decisions-model'

/** What ⌘↵ does for the row on screen; null when its default is not a key's to press. */
export type PrimaryRef = MutableRefObject<(() => void) | null>

export interface AskDoors {
  onAnswer(panelId: string, requestId: string, allow: boolean, scope?: 'session'): void
  /** Null when it was sent; else why not. */
  onReply(panelId: string, text: string): Promise<string | null>
  /** A chat can be answered here; a terminal is answered in itself. */
  canReply(panelId: string): boolean
  onOpenPanel(panelId: string): void
  onDismiss(key: string): void
}

/* ── An ask ──────────────────────────────────────────────────────────────── */

export function Asks({ asks, title, doors, onDecided, primary }: { asks: readonly QueueDecision[]; title?: string; doors: AskDoors; onDecided: () => void; primary: PrimaryRef }): JSX.Element {
  const first = asks[0]?.inbox?.approval
  // Once only, never a standing allow, and never for what is asked every time
  // because it is dangerous, nor for a plan nobody has read (M700, M358).
  const quick = first !== undefined && first.risk !== 'high' && first.toolName !== PLAN_TOOL
  useEffect(() => {
    primary.current = quick && first !== undefined ? () => { doors.onAnswer(first.id, first.requestId, true); onDecided() } : null
    return () => { primary.current = null }
  })
  return <div className="decide__asks">{asks.map((d) => <Ask key={d.key} decision={d} {...(title === undefined ? {} : { title })} doors={doors} onDecided={onDecided} />)}</div>
}

function Ask({ decision: d, title, doors, onDecided }: { decision: QueueDecision; title?: string; doors: AskDoors; onDecided: () => void }): JSX.Element {
  const item = d.inbox
  const approval = item?.approval
  const panelId = item?.panelId ?? (d.evidence.kind === 'review' ? '' : d.evidence.panelId)
  if (approval !== undefined && item !== undefined) {
    const others = item.members.filter((m) => m.requestId !== undefined && m.requestId !== approval.requestId)
    return (
      <div className="decide__ask" data-decision-ask="permission">
        <ApprovalDetail approval={approval} agent={item.label} {...(title === undefined ? {} : { task: title })}
          onAnswer={(allow, scope) => { doors.onAnswer(approval.id, approval.requestId, allow, scope); onDecided() }} />
        {others.length > 0 && (
          <button type="button" className="decide__button" {...shellControl(() => { for (const m of item.members) if (m.requestId !== undefined) doors.onAnswer(m.panelId, m.requestId, true); onDecided() })}>
            Allow once for all {item.members.length} agents asking this
          </button>
        )}
      </div>
    )
  }
  return (
    <div className="decide__ask" data-decision-ask={d.kind}>
      <p className="decide__ask-text">{d.text}</p>
      {item?.context !== undefined && <blockquote className="decide__quote">{outward(item.context, `panel ${panelId}`).text}</blockquote>}
      {d.kind === 'lost'
        ? <div className="decide__row"><button type="button" className="decide__button" {...shellControl(() => doors.onOpenPanel(panelId))}>Go to it</button><button type="button" className="decide__button" {...shellControl(() => doors.onDismiss(d.key))}>Dismiss</button></div>
        : d.kind === 'question' && doors.canReply(panelId)
          ? <Reply panelId={panelId} doors={doors} onDecided={onDecided} />
          : <div className="decide__row"><button type="button" className="decide__button decide__button--primary" data-decision-open {...shellControl(() => doors.onOpenPanel(panelId))}>{d.kind === 'cap' ? 'Open it to raise the cap' : 'Answer in its terminal'}</button></div>}
    </div>
  )
}

function Reply({ panelId, doors, onDecided }: { panelId: string; doors: AskDoors; onDecided: () => void }): JSX.Element {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const send = (): void => {
    if (text.trim() === '' || busy) return
    setBusy(true)
    void doors.onReply(panelId, text.trim()).then((refused) => { setBusy(false); if (refused === null) { setText(''); onDecided() } else setNote(refused) }, (e: unknown) => { setBusy(false); setNote(String(e)) })
  }
  return (
    <form className="decide__compose" onSubmit={(e) => { e.preventDefault(); send() }}>
      <textarea className="decide__input" aria-label="Your reply" placeholder="Reply" rows={3} value={text} data-decision-reply onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); e.stopPropagation(); send() } }} />
      <div className="decide__row">
        <button type="submit" className="decide__button decide__button--primary" disabled={busy || text.trim() === ''}>Send reply</button>
        <button type="button" className="decide__button" {...shellControl(() => doors.onOpenPanel(panelId))}>Open the conversation</button>
      </div>
      {note !== null && <p className="decide__note" role="status">{note}</p>}
    </form>
  )
}

/* ── A task ──────────────────────────────────────────────────────────────── */

export interface TaskDecisionProps {
  row: DecisionRow
  item: PersistedWorkItem
  handoff: ReviewHandoff | undefined
  context: ReviewTaskContext | undefined
  memberIds: readonly string[]
  panels: readonly Panel[]
  doors: AskDoors
  primary: PrimaryRef
  rows: RunRow[] | null
  token: number
  onRefresh(): void
  onOpenTask(itemId: string): void
  onStartWork(itemId: string): void
  onDecided(): void
  /** The change landed or went back: said by the page, because the row is about to leave. */
  onSettled(sentence: string): void
}

export function TaskDecision(p: TaskDecisionProps): JSX.Element {
  const { row, item, context } = p
  const { receipt, checks, files, refresh } = useReceipt({ item, handoff: p.handoff, context, memberIds: p.memberIds, panels: p.panels, rows: p.rows, token: p.token, onRefresh: p.onRefresh })
  const verdict = verdictWords(receipt)
  const offer = acceptOffer(receipt)
  const accept = useDecisionAccept({ context, receipt, files, refresh, onLanded: (s) => p.onSettled(s) })
  const [sending, setSending] = useState(false)
  // For a repository whose changes land by request: the same receipt, out as a
  // pull request with its proof file, instead of a local merge.
  const publish = useLanePublish(context, () => outward(prBody(item, {
    checks: receipt.checks.filter((c) => c.outcome === 'passed' || c.outcome === 'failed' || c.outcome === 'stale').map((c) => ({ command: c.command, words: c.outcome === 'stale' ? 'ran on an earlier version' : c.outcome })),
    reviewedFiles: receipt.changed?.files ?? 0,
    openComments: openComments(item.comments ?? []).length
  }, 'Opened from a Terminal Canvas task.'), 'pull request body').text, { receipt, readHere: true })
  const asking = row.asks.length > 0
  const notStarted = row.section === 'waiting'

  // While something is asked, ⌘↵ belongs to the ask (Asks sets it).
  useEffect(() => {
    if (asking) return
    p.primary.current = sending || accept.busy || publish?.busy === true || publish?.armed != null ? null : accept.armed !== null ? accept.confirm : offer.offer ? accept.arm : null
    return () => { p.primary.current = null }
  })

  return (
    <article className="decide" data-decision={item.id} data-decision-section={row.section} aria-label={item.title}>
      <div className="decide__scroll">
        <header className="decide__head">
          <h2 className="decide__title">{item.title}</h2>
          {!notStarted && <p className="decide__verdict" data-tone={asking ? 'needs-you' : verdict.tone} data-decision-verdict={receipt.verdict}><span className="decide__dot" aria-hidden="true" />{asking ? 'Stopped until you answer' : verdict.word}</p>}
        </header>
        {asking && <Asks asks={row.asks} title={item.title} doors={p.doors} onDecided={p.onDecided} primary={p.primary} />}
        {notStarted
          ? <>{item.brief !== undefined && <p className="receipt__text">{item.brief}</p>}<p className="receipt__none">No agent has this yet.</p></>
          : <><RuleNote item={item} /><ReceiptView receipt={receipt} checks={checks} files={files} {...(context === undefined ? {} : { context })} onChecksStarted={refresh} /></>}
      </div>
      <footer className="decide__bar">
        {publish?.outcome != null && <p className="decide__note" role="status" data-decision-publish-outcome>{publish.outcome}</p>}
        {accept.outcome !== null && <p className="decide__note" role="status" data-decision-outcome>{accept.outcome}</p>}
        {sending && context !== undefined ? (
          <SendBack item={item} context={context} checks={latestChecks(checks ?? [])} onCancel={() => setSending(false)} onSent={() => { setSending(false); p.onSettled(`Sent back: ${item.title}`) }} />
        ) : publish !== null && publish.armed !== null ? (
          <div className="decide__row" role="group" aria-label="Confirm">
            <p className="decide__plan">{publish.armed}</p>
            <button type="button" className="decide__button" disabled={publish.busy} {...shellControl(publish.onCancel)}>Cancel</button>
            <button type="button" className="decide__button decide__button--primary" data-decision-publish-confirm disabled={publish.busy} {...shellControl(publish.onConfirm)}>{publish.busy ? 'Pushing…' : 'Push and open'}</button>
          </div>
        ) : accept.armed !== null ? (
          <div className="decide__row" role="group" aria-label="Confirm">
            <p className="decide__plan" data-decision-plan>{accept.armed}{offer.offer && offer.anyway ? ' Some of it is still unproven.' : ''}</p>
            <button type="button" className="decide__button" disabled={accept.busy} {...shellControl(accept.cancel)}>Cancel</button>
            <button type="button" className="decide__button decide__button--primary" data-decision-confirm disabled={accept.busy} {...shellControl(accept.confirm)}>{accept.busy ? 'Accepting…' : 'Accept'}</button>
          </div>
        ) : (
          <div className="decide__row">
            {/* One filled button, and which one it is is the recommendation:
                Accept when it is proven, Send back when a check failed. */}
            {notStarted && <button type="button" className="decide__button decide__button--primary" {...shellControl(() => p.onStartWork(item.id))}>Start work</button>}
            {!notStarted && receipt.verdict !== 'accepted' && context !== undefined && (
              <>
                <button type="button" className={`decide__button${offer.offer && !offer.anyway && !asking ? ' decide__button--primary' : ''}`} data-decision-accept={offer.offer ? (offer.anyway ? 'anyway' : 'proven') : 'blocked'}
                  disabled={!offer.offer || accept.busy} title={offer.offer ? 'See exactly what will be merged, then confirm' : offer.reason} {...shellControl(accept.arm)}>
                  {accept.busy ? 'Reading…' : offer.offer && offer.anyway ? 'Accept anyway…' : 'Accept…'}
                </button>
                <button type="button" className={`decide__button${receipt.verdict === 'failed' && !asking ? ' decide__button--primary' : ''}`} data-decision-send-back disabled={receipt.changed === null} {...shellControl(() => setSending(true))}>Send back…</button>
              </>
            )}
            {item.pr !== undefined
              ? <button type="button" className="decide__button decide__button--quiet" {...shellControl(() => { void window.canvas.links.open({ panelId: item.panelId ?? '', target: item.pr?.url ?? '' }) })}>Pull request #{item.pr.number}</button>
              : !notStarted && publish !== null && offer.offer && <button type="button" className="decide__button decide__button--quiet" data-decision-publish disabled={publish.busy || publish.blocked !== null} title={publish.blocked ?? 'Push the branch and open a pull request, with the proof file in it'} {...shellControl(publish.onArm)}>{publish.busy ? 'Reading…' : 'Open pull request…'}</button>}
            <span className="decide__gap" />
            <button type="button" className="decide__button decide__button--quiet" data-decision-open-task {...shellControl(() => p.onOpenTask(item.id))}>Open task</button>
          </div>
        )}
        {!notStarted && !offer.offer && receipt.verdict !== 'accepted' && context !== undefined && accept.outcome === null && !asking && <p className="decide__note">Accept is off: {offer.reason}.</p>}
      </footer>
    </article>
  )
}

/**
 * The message is shown whole before it goes, because it is the person's name on
 * it: their words, then the failed checks and open comments the app attaches.
 */
function SendBack({ item, context, checks, onCancel, onSent }: { item: PersistedWorkItem; context: ReviewTaskContext; checks: ReturnType<typeof latestChecks>; onCancel: () => void; onSent: () => void }): JSX.Element {
  const [words, setWords] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  const failed = useMemo(() => checks.filter((c) => c.outcome === 'failed'), [checks])
  const lines = useFailingLastLines(failed)
  const comments = item.comments ?? []
  const met = new Set(item.criteriaMet ?? [])
  const message = sendBackMessage({
    title: item.title, ...(item.brief === undefined ? {} : { brief: item.brief }), words, comments,
    failing: failed.map((c) => ({ command: c.command, ended: checkWords(c), ...(lines.get(c.key) === undefined ? {} : { lastLines: lines.get(c.key) as string[] }) })),
    unmet: (item.criteria ?? []).filter((c) => !met.has(c))
  })
  const closed = context.chatPanelId === undefined
  const send = (): void => {
    if (message === '' || busy || context.onSendFollowUp === undefined) return
    const going = new Set(openComments(comments).filter((c) => c.sentAt === undefined).map((c) => c.id))
    setBusy(true)
    void context.onSendFollowUp(item.id, message).then((refused) => {
      setBusy(false)
      if (refused !== null) { setNote(refused); return }
      const at = Date.now()
      if (going.size > 0) context.onComments?.(item.id, comments.map((c) => (going.has(c.id) ? { ...c, sentAt: at } : c)))
      onSent()
    }, (e: unknown) => { setBusy(false); setNote(String(e)) })
  }
  if (closed) {
    return (
      <div className="decide__row">
        <p className="decide__plan">This task's conversation is closed. Start it again to send it back.</p>
        <button type="button" className="decide__button" {...shellControl(onCancel)}>Cancel</button>
        {context.onStartAgain !== undefined && <button type="button" className="decide__button decide__button--primary" {...shellControl(() => context.onStartAgain?.(item.id))}>Start again</button>}
      </div>
    )
  }
  return (
    <form className="decide__compose" data-decision-compose onSubmit={(e) => { e.preventDefault(); send() }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel() } }}>
      <textarea ref={box} className="decide__input" aria-label="What should change?" placeholder="What should change?" rows={3} value={words} onChange={(e) => setWords(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); e.stopPropagation(); send() } }} />
      {message !== '' && <details className="decide__message" open={failed.length > 0}><summary>The whole message</summary><pre>{message}</pre></details>}
      <div className="decide__row">
        <button type="button" className="decide__button" {...shellControl(onCancel)}>Cancel</button>
        <button type="submit" className="decide__button decide__button--primary" data-decision-send disabled={busy || message === ''}>{busy ? 'Sending…' : 'Send back'}</button>
      </div>
      {note !== null && <p className="decide__note" role="status">{note}</p>}
    </form>
  )
}
