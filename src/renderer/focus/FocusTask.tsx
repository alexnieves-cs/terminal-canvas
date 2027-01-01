import { receiptOf } from '@shared/receipt'
import { receiptAgents } from '@renderer/decisions/useReceipt'
import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { Panel } from '@renderer/panels/panels'
import { isBrowserPanel, isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import type { PersistedWorkItem } from '@shared/work-items'
import type { ReviewHandoff } from '@shared/review-readiness'
import type { DiffLine } from '@shared/review'
import type { CheckRecord } from '@shared/check-evidence'
import { checkWords } from '@shared/check-evidence'
import { checkOutputShown } from '@shared/check-output'
import { outward } from '@shared/outward'
import { displayPath } from '@shared/display-path'
import { BACKENDS, backendOf, type AgentBackend } from '@shared/agent-backends'
import { sendRefusalSentence } from '@shared/agent-session'
import { agentWorkingOf, commentAnchorOf, commentPlace, composeFollowUp, openComments, type ReviewComment } from '@shared/review-comments'
import { shellControl } from '@renderer/shell/shell-control'
import type { ResolvedDecision, TaskGroup } from '@renderer/shell/task-queue'
import { waitedWords } from '@renderer/shell/decision-inbox'
import { ChatConversation } from '@renderer/chat/ChatConversation'
import { RunPane } from '@renderer/supervision/RunPane'
import { claimConversation } from '@renderer/chat/conversation-host'
import { deliverToComposer, insertIntoComposer, onChatTurnEnd, useChat } from '@renderer/chat/chat-store'
import { useAgentState } from '@renderer/session/agent-state-store'
import { TONE_WORKING } from '@renderer/panels/panel-state'
import { orchPhase } from '@renderer/orchestration/orchestration-model'
import { formatAgo } from '@renderer/shell/format-ago'
import { Menu, MenuTrigger, MenuContent, MenuItem } from '@renderer/primitives'
import { useLaneAccept } from '@renderer/review/useLaneAccept'
import { useLanePublish } from '@renderer/review/useLanePublish'
import { prBody } from '@shared/task-flow'
import type { QueueCheckRun } from '@renderer/shell/task-queue'
import type { TaskPlan } from '@shared/task-plan'
import { FocusPlan } from './FocusPlan'
import { OrchWorkbench, type BenchSubject } from '@renderer/orchestration/OrchWorkbench'
import { useOrchOutput, useOrchWorktrees } from '@renderer/orchestration/orch-view-hooks'
import { TaskReviewPanel } from '@renderer/review/TaskReviewPanel'
import { FOLDER_COMING } from '@renderer/canvas/same-workspace'
import { MARKS, markFrom } from '@renderer/canvas/ancestor-mark'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import { benchTabOf, clampSplit, focusHeaderOf, openingSide, shownAgent, sideLabel, FOCUS_SIDES, type FocusSide } from './focus-model'
import { readFocusPrefs, writeFocusPrefs } from './focus-prefs-store'

/**
 * M324. A TASK'S FOCUS VIEW — one task opened into a stable workspace.
 *
 * The CONVERSATION on one side: the same `ChatConversation` the canvas panel
 * renders (its queue, its approvals, its draft), claimed while this page is
 * open so the panel behind the page does not mount a second composer. The
 * EVIDENCE on the other: the Orchestrate workbench's own reads (Changes,
 * Checks, Output, Artifacts) bound to this task, the review node's own
 * review panel, and the task's bound preview when it has one. Nothing here
 * reads git or the ledger a second way — each side is a component that
 * already has one reader, handed this task as its subject.
 *
 * The HEADER keeps the task's title, repository, what is blocking it and
 * the next action on screen the whole time, in the queue's and the
 * handoff's own words (`focusHeaderOf`); the next action's press stays
 * inside the page — it opens the side or the conversation that answers it.
 *
 * THE LOOP THE PAGE EXISTS FOR — read a diff, comment on a line, send the
 * comments (or a failed check) as a correction, watch the next answer and
 * the next diff — never leaves it: a comment is written on the diff line
 * here, the follow-up lands in the conversation here, and a turn ending
 * re-reads the evidence here.
 *
 * It is a PAGE over the canvas (M268): the canvas stays mounted and its
 * camera is untouched, so Back returns to exactly the view that was left.
 * The split, the side, the open file and its scroll are remembered per task
 * (`focus-prefs-store.ts`).
 *
 * M326. THE PLACE A TASK IS WORKED ON. A new task opens here, and so does a
 * task chosen on Orchestrate's list. The header keeps the repository, the
 * branch, what the agent is doing right now, and the next action on screen;
 * the title is a switcher to the other open tasks, and switching keeps each
 * task's own side, file, scroll and conversation draft (the draft lives with
 * the chat, `chat-drafts.ts`). A task with more than one agent gets a compact
 * switcher over its conversation, remembered per task. The review's decision
 * — Mark reviewed, then Accept — is here too (`useLaneAccept`, the review
 * node's own flow), so start → read → comment → correct → check → accept
 * never leaves the page.
 */

export interface FocusTaskProps {
  item: PersistedWorkItem
  panels: readonly Panel[]
  workItems: readonly PersistedWorkItem[]
  /** The task's member panels (M203's membership). */
  memberIds: readonly string[]
  /** The queue's group for this task, when it needs the person. */
  group?: TaskGroup
  /**
   * The decisions this task already had answered, newest first — kept here,
   * in the task, after the queue lets go of them (`TaskQueue.history`).
   */
  history?: readonly ResolvedDecision[]
  handoff?: ReviewHandoff
  /** The review node's task context — the comment and follow-up doors. Absent for a task with no lane. */
  taskContext?: ReviewTaskContext
  backendAvailable(backend: AgentBackend): boolean
  teammateName(id: string | undefined): string | undefined
  taskHandoffOf(itemId: string): ReviewHandoff | undefined
  onRefreshTaskHandoffs(): void
  onPatchWorkItem(itemId: string, fields: Partial<PersistedWorkItem>): void
  onBack(): void
  /** Leave for the canvas and frame the task there. */
  onShowOnCanvas(itemId: string): void
  /** Leave for the canvas with a panel selected. */
  onJump(panelId: string): void
  /** Leave for the canvas and open a file there (the canvas's own file verb). */
  onOpenPath(path: string): void
  /** Open Start work for a task that has no conversation yet. */
  onStartWork(itemId: string): void
  /** M325. The side the opener asked for, and when — a new opening re-applies it. */
  initialSide?: FocusSide
  openedAt?: number
  /** M326. Open another task in this page (Back still returns where the first was opened from). */
  onSwitchTask?(itemId: string): void
  /** M326. Tasks that need the person, for the switcher's marks. */
  needsYou?: ReadonlySet<string>
  /** M327. The task's witnessed check runs, latest per command — the plan's check step reads them. */
  checkRuns?: readonly QueueCheckRun[]
  /** M327. Open a new agent for a plan step, its brief INSERTED in the composer. */
  onSpawnAgent?(opts: { cwd?: string; title: string }): Promise<{ id: string } | { reason: string }>
  onInterrupt?(panelId: string): void
}

const LAST_LINES = 12

export function FocusTask(props: FocusTaskProps): JSX.Element {
  const { item, panels, workItems, memberIds } = props
  const itemId = item.id
  // M326. The task's conversations: its own (the lane's) first, then every other
  // chat that is a member. The one shown is the person's choice, per task.
  const chats = useMemo(() => {
    // A plan step's agent is the task's too, even one started outside the lane.
    const owners = new Set((item.plan?.steps ?? []).map((st) => st.owner).filter((o): o is string => o !== undefined))
    const all = panels.filter(isChatPanel).filter((p) => p.rect.id === item.panelId || memberIds.includes(p.rect.id) || owners.has(p.rect.id))
    return [...all.filter((p) => p.rect.id === item.panelId), ...all.filter((p) => p.rect.id !== item.panelId)]
  }, [item.panelId, item.plan, panels, memberIds])
  const chatIds = chats.map((c) => c.rect.id)

  const previews = useMemo(() => panels.filter(isBrowserPanel).filter((p) => memberIds.includes(p.rect.id) && p.url !== ''), [panels, memberIds])
  // `page`, not a field named for the binding: the page is the pane's address,
  // and this view never reads the binding itself (`verify:meta preview-readers.1`).
  const has = { page: previews.length > 0, review: props.taskContext !== undefined, run: chats.length > 0 }
  const sides = FOCUS_SIDES.filter((s) => (s === 'preview' ? has.page : s === 'review' ? has.review : s === 'run' ? has.run : true))

  const hasPlan = item.plan !== undefined
  const [prefs, setPrefs] = useState(() => readFocusPrefs(itemId))
  const [side, setSideState] = useState<FocusSide>(() => openingSide(readFocusPrefs(itemId), { ...has, plan: hasPlan }, props.initialSide))
  // A task switched under a mounted page reads its OWN prefs; a new opening
  // (another press on Orchestrate's list) re-applies the side it asked for.
  const shownItem = useRef(itemId)
  const shownOpening = useRef(props.openedAt)
  useEffect(() => {
    if (shownItem.current === itemId && shownOpening.current === props.openedAt) return
    shownItem.current = itemId
    shownOpening.current = props.openedAt
    const next = readFocusPrefs(itemId)
    setPrefs(next)
    setSideState(openingSide(next, { ...has, plan: hasPlan }, props.initialSide))
  }, [itemId, props.openedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const patch = useCallback((p: Parameters<typeof writeFocusPrefs>[1]): void => { setPrefs(writeFocusPrefs(itemId, p)) }, [itemId])
  const setSide = (s: FocusSide): void => { setSideState(s); patch({ side: s }) }

  const chatId = shownAgent(chatIds, item.panelId, prefs.agent) ?? undefined
  const chat = chats.find((c) => c.rect.id === chatId)
  const hadOne = item?.panelId !== undefined && item.note !== FOLDER_COMING
  // One composer per chat: the canvas's panel stands aside while this page holds it.
  useEffect(() => (chatId === undefined ? undefined : claimConversation(chatId)), [chatId])
  const showAgent = (id: string): void => { if (id !== prefs.agent) patch({ agent: id }) }

  // The evidence re-reads when the conversation's turn ends — the next result is inspected where it lands.
  const [refresh, setRefresh] = useState(0)
  useEffect(() => onChatTurnEnd((id) => { if (id === chatId || memberIds.includes(id)) setRefresh((n) => n + 1) }), [chatId, memberIds])

  const worktrees = useOrchWorktrees(workItems)
  const lane = item.worktreeId === undefined ? undefined : worktrees.find((w) => w.id === item.worktreeId)
  const subject: BenchSubject = {
    kind: 'task', itemId, title: item.title, memberIds,
    ...(lane === undefined ? {} : { lane: { id: lane.id, path: lane.path, root: lane.root, branch: lane.branch } }),
    // The evidence is the TASK's — its own conversation's, whichever agent is shown.
    ...(chatIds.includes(item.panelId ?? '') ? { chatId: item.panelId as string } : chatId === undefined ? {} : { chatId })
  }
  // Output: the task's terminal when it has one (a build, a server), its conversation otherwise.
  const terminal = panels.find((p) => memberIds.includes(p.rect.id) && isTerminalPanel(p))
  const outputId = terminal?.rect.id ?? chatId ?? null
  const outputLines = useOrchOutput(outputId, terminal !== undefined ? 'terminal' : 'chat', side === 'output')
  const outputPanel = outputId === null ? undefined : panels.find((p) => p.rect.id === outputId)

  const repository = lane !== undefined ? displayPath(lane.root).short : chat !== undefined ? displayPath(chat.chat.cwd).short : item.key ?? 'no repository yet'
  const header = focusHeaderOf({
    ...(props.group === undefined ? {} : { group: props.group }),
    ...(props.handoff === undefined ? {} : { handoff: props.handoff }),
    hasConversation: chat !== undefined
  })
  const composerRef = useRef<HTMLElement | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const goConversation = (): void => { composerRef.current?.querySelector<HTMLTextAreaElement>('[data-chat-input]')?.focus({ preventScroll: true }) }
  // A plan step handed to an agent: show that agent FIRST — so this page claims
  // its conversation before anything is inserted (the canvas's panel behind
  // would otherwise take the insert) — then put the brief in its composer and
  // give it the keyboard once it has mounted. `deliverToComposer` waits for a
  // brand-new chat's session to exist.
  const showAgentWith = (id: string, text?: string): void => {
    showAgent(id)
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      if (text === undefined) { goConversation(); return }
      void deliverToComposer(id, text, { focus: true })
    }))
  }
  const go = (): void => {
    if (header.go === null) { if (chat === undefined) props.onStartWork(itemId); return }
    if (header.go.kind === 'conversation') goConversation()
    else setSide(header.go.side)
  }

  /* ── The split ── */
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ x: number; w: number; left: number } | null>(null)
  const [liveSplit, setLiveSplit] = useState<number | null>(null)
  const split = liveSplit ?? prefs.split
  const onSplitDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const body = bodyRef.current
    if (e.button !== 0 || body === null) return
    const r = body.getBoundingClientRect()
    drag.current = { x: e.clientX, w: r.width, left: r.left }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* a synthetic pointer */ }
    e.preventDefault()
  }
  const onSplitMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    if (d === null || d.w <= 0) return
    setLiveSplit(clampSplit((e.clientX - d.left) / d.w))
  }
  const onSplitUp = (): void => {
    if (drag.current === null) return
    drag.current = null
    if (liveSplit !== null) patch({ split: liveSplit })
    setLiveSplit(null)
  }

  /* ── Review comments on the diff ── */
  const ctx = props.taskContext
  const comments = item.comments ?? []
  const [picked, setPicked] = useState<{ path: string; side: 'new' | 'old'; line: number; quote: string } | null>(null)
  const [commentText, setCommentText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const openFile = prefs.file
  const commented = useMemo(() => new Set(comments.filter((c) => c.path === openFile && c.resolved !== true).map((c) => `${c.side}:${c.line}`)), [comments, openFile])
  const pickLine = (path: string, line: DiffLine): void => {
    const anchor = commentAnchorOf(line)
    if (anchor === null) return
    setPicked({ path, ...anchor })
    setCommentText('')
    setNote(null)
  }
  const addComment = (): void => {
    if (picked === null || ctx?.onComments === undefined || commentText.trim() === '') return
    const c: ReviewComment = { id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, path: picked.path, side: picked.side, line: picked.line, quote: picked.quote, body: commentText.trim(), at: Date.now() }
    ctx.onComments(itemId, [...comments, c])
    setPicked(null)
    setCommentText('')
  }
  const unsent = openComments(comments).filter((c) => c.sentAt === undefined)
  const commentFollowUp = composeFollowUp({ title: item.title, ...(item.brief === undefined ? {} : { brief: item.brief }), comments: unsent, failing: [], unmet: [] })
  const sendComments = (): void => {
    if (chatId === undefined || commentFollowUp === '') return
    const ids = new Set(unsent.map((c) => c.id))
    void Promise.resolve(window.canvas.agentSession.send(chatId, commentFollowUp, [])).then((answer) => {
      const refused = sendRefusalSentence(answer)
      if (refused !== null) { setNote(refused); return }
      const now = Date.now()
      ctx?.onComments?.(itemId, comments.map((c) => (ids.has(c.id) ? { ...c, sentAt: now } : c)))
      setNote(answer === 'queued' ? 'Sent. It waits in the conversation\'s list until this turn ends' : 'Sent to the conversation. The comments stay open until you resolve them')
    })
  }
  const draftComments = (): void => {
    if (chatId === undefined || commentFollowUp === '') return
    insertIntoComposer(chatId, commentFollowUp, { focus: true })
  }

  /* ── A failed check's follow-up, into the composer beside it ── */
  const checkFollowUp = (c: CheckRecord): void => {
    if (chatId === undefined) { setNote('This task has no conversation to send the failure to'); return }
    const compose = (lastLines?: string[]): void => {
      const text = composeFollowUp({ title: item.title, comments: [], failing: [{ command: c.command, ended: checkWords(c), ...(lastLines === undefined ? {} : { lastLines }) }], unmet: [] })
      insertIntoComposer(chatId, text, { focus: true })
    }
    const door = window.canvas?.ledger?.output
    if (c.outputId === undefined || typeof door !== 'function') { compose(); return }
    void door(c.outputId).then((read) => {
      if (read.kind !== 'ok') { compose(); return }
      const text = checkOutputShown(read.record, `panel ${c.panelId}`)
      compose(text.split('\n').filter((l) => l.trim() !== '').slice(-LAST_LINES))
    }, () => compose())
  }

  // The review panel's two conversation doors stay IN the page: an insert into
  // the composer beside it, never a jump to the canvas.
  const reviewContext: ReviewTaskContext | undefined = ctx === undefined ? undefined : {
    ...ctx,
    onDraftFollowUp: (_id, text) => { if (chatId !== undefined) insertIntoComposer(chatId, text, { focus: true }) },
    onContinue: (_id, paths) => { if (chatId !== undefined) insertIntoComposer(chatId, paths.length === 0 ? 'I have looked at the lane and it holds no changes. ' : `I have reviewed these changes:\n${paths.slice(0, 10).map((p) => `- ${p}`).join('\n')}\n\n`, { focus: true }) }
  }
  // The checks the workbench read for this subject, kept for the review side
  // (the same read — the review never asks a second time).
  const [laneChecks, setLaneChecks] = useState<readonly CheckRecord[] | null>(null)
  const press = (run: () => void) => (e: ReactMouseEvent): void => { e.preventDefault(); e.stopPropagation(); run() }

  // Esc goes back — unless a text field has the keyboard (Esc there is the field's).
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'Escape') return
    const t = e.target as HTMLElement
    if (t.closest('input, textarea, select, [contenteditable="true"]') !== null) return
    e.preventDefault()
    props.onBack()
  }

  const backend = chat === undefined ? undefined : backendOf(chat.chat)
  const benchTab = benchTabOf(side)
  const [previewIndex, setPreviewIndex] = useState(0)
  const preview = previews[Math.min(previewIndex, previews.length - 1)]

  /* ── M326. The decision, in the page: Mark reviewed, then Accept ── */
  const accept = useLaneAccept(ctx, false, () => setRefresh((n) => n + 1))
  const h = ctx?.handoff
  const signature = h?.changes?.signature
  const markable = ctx !== undefined && signature !== undefined && (h?.state === 'ready' || h?.state === 'shared')
  const reviewedNow = h?.standing === 'current'
  const accepted = h?.state === 'accepted'
  // M858 (WF2). The loop's last step from here: the request's body is the
  // task's evidence (what the person asked, what they read, the checks this
  // canvas watched), through the outward gate, read at the press.
  const publish = useLanePublish(ctx, () => outward(prBody(item, {
    checks: (laneChecks ?? []).filter((c) => c.outcome !== 'running' && c.outcome !== 'not-run').map((c) => ({ command: c.command, words: checkWords(c), ...(c.tested === undefined ? {} : { tested: c.tested.base.slice(0, 10) }) })),
    reviewedFiles: ctx?.reviewed?.files ?? ctx?.paths.length ?? 0,
    openComments: openComments(ctx?.comments ?? []).length
  }, 'Opened from a Terminal Canvas task.'), 'pull request body').text,
  // M911. The proof goes out in the change's own commit (docs/proof.md).
  { receipt: receiptOf({ item, ...(h === undefined ? {} : { handoff: h }), checks: laneChecks, agents: receiptAgents(panels, item, memberIds) }) })
  const markReviewed = (): void => {
    if (!markable || ctx === undefined || signature === undefined) return
    ctx.onMarkReviewed(itemId, signature, ctx.paths.length, h?.changes?.identity)
    ctx.onRefresh()
  }
  const decision = ctx === undefined || (!markable && !accepted && accept?.outcome == null && publish?.outcome == null) ? null : (
    <div className="focus__decide" data-focus-decide={accepted ? 'accepted' : reviewedNow ? 'reviewed' : 'unreviewed'}>
      {publish !== null && publish.armed !== null ? (
        <>
          <span className="focus__decide-sentence" data-focus-publish-armed>{publish.armed}</span>
          <button type="button" className="focus__primary" data-focus-publish-confirm disabled={publish.busy} {...shellControl(publish.onConfirm)}>{publish.busy ? 'Pushing…' : 'Push and open'}</button>
          <button type="button" className="focus__secondary" disabled={publish.busy} {...shellControl(publish.onCancel)}>Cancel</button>
        </>
      ) : accept !== null && accept.armed !== null ? (
        <>
          <span className="focus__decide-sentence" data-focus-accept-armed>{accept.armed}</span>
          <button type="button" className="focus__primary" data-focus-accept-confirm disabled={accept.busy} {...shellControl(accept.onConfirm)}>{accept.busy ? 'Merging…' : 'Merge'}</button>
          <button type="button" className="focus__secondary" disabled={accept.busy} {...shellControl(accept.onCancel)}>Cancel</button>
        </>
      ) : accepted ? (
        <span className="focus__decide-sentence">{h?.detail}</span>
      ) : (
        <>
          <span className="focus__decide-sentence">{reviewedNow ? 'You have read the current changes.' : `${ctx.paths.length} file${ctx.paths.length === 1 ? '' : 's'} changed. Read them, then mark them reviewed.`}</span>
          {/* ONE filled primary: Mark reviewed until the current changes are read, then Accept. */}
          <button type="button" className={reviewedNow ? 'focus__secondary' : 'focus__primary'} data-focus-mark-reviewed disabled={!markable}
            title={markable ? 'record that you have read these changes' : h?.detail} {...shellControl(markReviewed)}>{ctx.reviewed === undefined ? 'Mark reviewed' : 'Mark reviewed again'}</button>
          {accept !== null && (
            <button type="button" className={reviewedNow ? 'focus__primary' : 'focus__secondary'} data-focus-accept disabled={accept.blocked !== null || accept.busy}
              title={accept.blocked ?? 'merge this task\'s branch into your main branch. You see the plan first'} {...shellControl(accept.onArm)}>{accept.busy ? 'Reading…' : 'Accept…'}</button>
          )}
          {publish !== null && (
            <button type="button" className="focus__secondary" data-focus-publish disabled={publish.blocked !== null || publish.busy}
              title={publish.blocked ?? 'commit what you reviewed, push this task\'s branch, and open a pull request. You see the plan first'} {...shellControl(publish.onArm)}>{publish.busy ? 'Reading…' : 'Open pull request…'}</button>
          )}
        </>
      )}
      {accept?.outcome != null && <span className="focus__decide-outcome" role="status" data-focus-accept-outcome>{accept.outcome}</span>}
      {publish?.outcome != null && <span className="focus__decide-outcome" role="status" data-focus-publish-outcome={publish.url === null ? 'not-opened' : 'opened'}>{publish.outcome}</span>}
    </div>
  )

  /* ── M326. The task switcher ── */
  const [switchOpen, setSwitchOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const otherTasks = workItems.filter((w) => w.id !== itemId && w.state !== 'done').slice(0, 20)

  return (
    <div className="focus-view" data-focus-task={itemId} data-focus-side={side} onKeyDown={onKey} role="region" aria-label={`Focus: ${item.title}`}>
      <header className="focus__head">
        <button type="button" className="focus__back" data-focus-back title="Back to where you were (Esc)" {...shellControl(props.onBack)}>← Back</button>
        <div className="focus__id">
          {props.onSwitchTask !== undefined && otherTasks.length > 0 ? (
            <Menu open={switchOpen} onOpenChange={setSwitchOpen}>
              {/* Still the page's heading; the heading is the switcher's trigger. */}
              <h1 className="focus__title" data-focus-title title={item.title}>
                <MenuTrigger className="focus__switch" data-focus-switch aria-label={`${item.title}: switch to another task`}>
                  <span className="focus__title-text">{item.title}</span><span className="focus__switch-caret" aria-hidden="true">▾</span>
                </MenuTrigger>
              </h1>
              <MenuContent>
                <div className="focus__menu" role="menu" data-focus-switch-menu>
                  {otherTasks.map((w) => (
                    <MenuItem key={w.id} className="focus__menu-item" data-focus-switch-to={w.id} onSelect={() => props.onSwitchTask?.(w.id)}>
                      {props.needsYou?.has(w.id) === true && <span className="status-dot" data-tone="needs-you" aria-label="needs you" />}
                      <span className="focus__menu-label">{w.title}</span>
                    </MenuItem>
                  ))}
                </div>
              </MenuContent>
            </Menu>
          ) : (
            <h1 className="focus__title" data-focus-title title={item.title}>{item.title}</h1>
          )}
          <span className="focus__repo" data-focus-repo title={lane?.path ?? chat?.chat.cwd}>{repository}{lane !== undefined ? ` · ${lane.branch}` : ''}{backend !== undefined ? ` · ${BACKENDS[backend].label}` : ''}</span>
          {chatId !== undefined && <FocusActivity panelId={chatId} />}
        </div>
        <div className="focus__state">
          {header.blocker !== null && <p className="focus__blocker" data-focus-blocker role="status">{header.blocker}</p>}
          <button type="button" className="focus__next" data-focus-next disabled={header.go === null && chat !== undefined}
            title={header.go === null ? header.next : `${header.next}, here, without leaving this page`} {...shellControl(go)}>
            <span className="focus__next-label">Next</span> {header.next}
          </button>
          {(props.history?.length ?? 0) > 0 && (
            <button type="button" className="focus__history-toggle" data-focus-history-toggle aria-expanded={historyOpen}
              title="Requests, failed checks and reviews this task already had answered" {...shellControl(() => setHistoryOpen((v) => !v))}>
              Answered · {props.history?.length}
            </button>
          )}
          {historyOpen && (props.history?.length ?? 0) > 0 && (
            <ol className="focus__history" data-focus-history>
              {props.history?.map((h) => (
                <li key={h.key} className="focus__history-row" data-focus-history-kind={h.kind} data-focus-history-outcome={h.outcome}>
                  <span className="focus__history-text">{h.text}</span>
                  <span className="focus__history-at">{((w) => (w === 'just now' ? w : `${w} ago`))(waitedWords(h.at, Date.now()))}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <Menu open={moreOpen} onOpenChange={setMoreOpen}>
          <MenuTrigger className="focus__more" aria-label="More" data-focus-more>⋯</MenuTrigger>
          <MenuContent>
            <div className="focus__menu" role="menu">
              <MenuItem className="focus__menu-item" data-focus-show-canvas onSelect={() => props.onShowOnCanvas(itemId)}>Show on canvas</MenuItem>
              {chat === undefined && <MenuItem className="focus__menu-item" onSelect={() => props.onStartWork(itemId)}>Start task…</MenuItem>}
            </div>
          </MenuContent>
        </Menu>
      </header>

      <div className="focus__body" ref={bodyRef} style={{ gridTemplateColumns: `${(split * 100).toFixed(1)}% 8px minmax(0, 1fr)` }}>
        <section className="focus__conversation" data-focus-conversation={chatId ?? ''} ref={composerRef} aria-label="Conversation">
          {/* M326. More than one agent on the task: which conversation is shown. */}
          {chats.length > 1 && (
            <div className="focus__agents" role="tablist" aria-label="Agents on this task" data-focus-agents={chats.length}>
              {chats.map((c) => (
                <AgentTab key={c.rect.id} id={c.rect.id} title={c.title ?? c.rect.id} on={c.rect.id === chatId} onPick={() => showAgent(c.rect.id)} />
              ))}
            </div>
          )}
          {chat !== undefined && backend !== undefined ? (
            // Keyed by the chat: a task switched under a mounted page is a NEW
            // conversation, and its draft, attachments and queue edit must not
            // carry over (nor the old draft be written under the new id).
            <ChatConversation key={chat.rect.id} id={chat.rect.id} chat={chat.chat} backend={backend} claudeAvailable={props.backendAvailable(backend)}
              {...(props.teammateName(chat.chat.teammateId) === undefined ? {} : { teammateName: props.teammateName(chat.chat.teammateId) as string })}
              taskId={itemId} />
          ) : (
            <div className="focus__empty" data-focus-no-conversation>
              <p>{hadOne ? 'This task\'s conversation was closed.' : 'This task has no conversation yet.'}</p>
              <button type="button" className="pf__verb pf__verb--word" data-focus-start {...shellControl(() => props.onStartWork(itemId))}>{hadOne ? 'Continue in a new conversation…' : 'Start work…'}</button>
            </div>
          )}
        </section>
        <div className="focus__split" role="separator" aria-orientation="vertical" aria-label="Resize the conversation" data-focus-split={split}
          onPointerDown={onSplitDown} onPointerMove={onSplitMove} onPointerUp={onSplitUp} onPointerCancel={onSplitUp}
          onDoubleClick={() => patch({ split: 0.42 })} />
        <section className="focus__evidence" aria-label="Evidence">
          <div className="orch__tabs focus__tabs" role="tablist" aria-label="Evidence">
            {sides.map((s) => (
              <button key={s} type="button" role="tab" aria-selected={side === s} data-focus-side-button={s}
                className={`orch__tab${side === s ? ' orch__tab--on' : ''}`} {...shellControl(() => setSide(s))}>
                {sideLabel(s)}{s === 'review' && unsent.length > 0 ? ` · ${unsent.length}` : ''}
              </button>
            ))}
          </div>
          {(side === 'changes' || side === 'review') && decision}
          <div className="focus__pane">
            {side === 'plan' ? (
              <FocusPlan
                itemId={itemId} title={item.title}
                {...(item.brief === undefined ? {} : { brief: item.brief })}
                {...(item.plan === undefined ? {} : { plan: item.plan })}
                {...(item.checks?.[0] === undefined ? {} : { check: item.checks[0] })}
                {...(item.panelId === undefined || !chatIds.includes(item.panelId) ? {} : { ownChat: item.panelId })}
                chats={chats.map((c) => ({ id: c.rect.id, title: c.title ?? c.rect.id }))}
                {...(lane === undefined ? {} : { lanePath: lane.path })}
                runs={props.checkRuns ?? []}
                review={{ standing: h?.standing ?? 'none', accepted: accepted || item.merged !== undefined }}
                onPatchPlan={(plan: TaskPlan | undefined) => props.onPatchWorkItem(itemId, { plan })}
                {...(props.onSpawnAgent === undefined ? {} : { onSpawnAgent: props.onSpawnAgent })}
                onShowAgent={showAgentWith}
                {...(props.onInterrupt === undefined ? {} : { onInterrupt: props.onInterrupt })}
                {...(ctx?.onRunChecks === undefined ? {} : { onRunCheck: (command: string) => ctx.onRunChecks!(itemId, command) })}
                onReview={() => setSide(has.review ? 'review' : 'changes')}
              />
            ) : side === 'run' && chatId !== undefined ? (
              // M671. The shown agent's run: Creance's timeline and tool card over the same store as the conversation.
              <RunPane key={chatId} panelId={chatId} />
            ) : benchTab !== null ? (
              <OrchWorkbench
                subject={subject} current={subject} pinned={null} onPin={() => {}}
                tab={benchTab} onTab={() => {}} height={0} onHeight={() => {}} open onOpen={() => {}} reading
                panels={panels} workItems={workItems} worktrees={worktrees}
                taskHandoffOf={props.taskHandoffOf} onRefreshTaskHandoffs={props.onRefreshTaskHandoffs}
                onPatchWorkItem={props.onPatchWorkItem} onOpenPath={props.onOpenPath} onJump={props.onJump}
                output={{ panelId: outputId, title: outputPanel?.title ?? undefined, command: undefined, lines: outputLines }}
                refresh={refresh}
                onChecks={(_key, checks) => {
                  // M923. The bench hands over a new array on every render, so storing it as it
                  // came redrew the page, which made another: a task page nobody touched kept the
                  // whole window busy. Keep the array we have while it says the same thing.
                  if (checks !== null) setLaneChecks((was) => (JSON.stringify(was) === JSON.stringify(checks) ? was : checks))
                }}
                focus={{
                  ...(prefs.file === undefined ? {} : { file: prefs.file }),
                  ...(prefs.scroll === undefined ? {} : { scroll: prefs.scroll }),
                  onFile: (path) => { if (path !== prefs.file) patch({ file: path }) },
                  onScroll: (path, top) => patch({ file: path, scroll: top }),
                  ...(ctx?.onComments === undefined ? {} : { onLine: pickLine }),
                  commented,
                  ...(picked === null || picked.path !== openFile ? {} : { picked: `${picked.side}:${picked.line}` }),
                  onCheckFollowUp: checkFollowUp
                }} />
            ) : side === 'review' && reviewContext !== undefined ? (
              <div className="focus__review" data-focus-review>
                <TaskReviewPanel
                  itemId={itemId} title={item.title}
                  {...(item.brief === undefined ? {} : { brief: item.brief })}
                  {...(item.criteria === undefined ? {} : { criteria: item.criteria })}
                  {...(item.criteriaMet === undefined ? {} : { criteriaMet: item.criteriaMet })}
                  {...(item.comments === undefined ? {} : { comments: item.comments })}
                  standing={reviewContext.handoff.standing}
                  agentWorking={agentWorkingOf(reviewContext.handoff.state)}
                  checks={laneChecks}
                  readOnly={false}
                  chatOpen={chatId !== undefined}
                  press={press}
                  {...(reviewContext.onToggleCriterion === undefined ? {} : { onToggleCriterion: reviewContext.onToggleCriterion })}
                  {...(reviewContext.onComments === undefined ? {} : { onComments: reviewContext.onComments })}
                  {...(reviewContext.onSendFollowUp === undefined ? {} : { onSendFollowUp: reviewContext.onSendFollowUp })}
                  {...(reviewContext.onDraftFollowUp === undefined ? {} : { onDraftFollowUp: reviewContext.onDraftFollowUp })}
                  {...(reviewContext.onRunChecks === undefined ? {} : { onRunChecks: reviewContext.onRunChecks })}
                  {...(reviewContext.suggestCheck === undefined ? {} : { suggestCheck: reviewContext.suggestCheck })}
                  reviewedFiles={reviewContext.reviewed?.files} />
              </div>
            ) : side === 'preview' && preview !== undefined ? (
              <FocusPreview url={preview.url} title={preview.title ?? preview.url}
                others={previews.length > 1 ? previews.map((p, i) => ({ i, label: p.title ?? p.url })) : []} onPick={setPreviewIndex}
                onShow={() => props.onJump(preview.rect.id)} />
            ) : (
              <p className="orch__caption">Nothing to show on this side.</p>
            )}
          </div>
          {/* The comment bar: the line picked on the diff, the words, and the
              comments not yet sent — composed into ONE follow-up that goes to
              the conversation on the left (or into its composer, to edit). */}
          {side === 'changes' && ctx?.onComments !== undefined && (picked !== null || unsent.length > 0 || note !== null) && (
            <div className="focus__comments" data-focus-comments={unsent.length}>
              {picked !== null && (
                <div className="focus__comment-new" data-focus-comment-new={`${picked.path}:${picked.side}:${picked.line}`}>
                  <span className="focus__comment-place">Comment on <code>{commentPlace(picked)}</code>{picked.quote.trim() !== '' ? <> — <code className="focus__comment-quote">{picked.quote.trim().slice(0, 80)}</code></> : null}</span>
                  <textarea className="focus__comment-input" data-focus-comment-input data-edit-owner rows={2} value={commentText} autoFocus placeholder="What should change here?"
                    onChange={(e) => setCommentText(e.target.value)}
                    onKeyDown={(e) => { e.stopPropagation(); if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); addComment() } if (e.key === 'Escape') { e.preventDefault(); setPicked(null) } }} />
                  <span className="orch__roster-actions">
                    <button type="button" className="orch__mini" data-focus-comment-add disabled={commentText.trim() === ''} {...shellControl(addComment)}>Add comment</button>
                    <button type="button" className="orch__mini" {...shellControl(() => setPicked(null))}>Cancel</button>
                  </span>
                </div>
              )}
              {unsent.length > 0 && (
                <div className="focus__comment-send">
                  <span>{unsent.length} comment{unsent.length === 1 ? '' : 's'} not sent yet</span>
                  <button type="button" className="orch__mini" data-focus-comments-send disabled={chatId === undefined} title={chatId === undefined ? 'this task has no conversation' : 'Send the comments as one numbered follow-up to the conversation'} {...shellControl(sendComments)}>Send to the agent</button>
                  <button type="button" className="orch__mini" data-focus-comments-draft disabled={chatId === undefined} title="Put the follow-up in the composer to edit before sending" {...shellControl(draftComments)}>Edit first</button>
                </div>
              )}
              {note !== null && <p className="orch__caption" data-focus-comments-note role="status">{note}</p>}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

/**
 * M326. What the shown agent is doing RIGHT NOW, in one line: the tool it is
 * using, that it is thinking, that it waits on the person, or when its last
 * turn ended. The phase is `orchPhase`'s (the Orchestrate inspector's own
 * reading); a tool name is the agent's text too, so it crosses the gate.
 */
function FocusActivity({ panelId }: { panelId: string }): JSX.Element {
  const chat = useChat(panelId)
  const state = useAgentState(panelId)
  const blocks = chat.live !== null ? chat.live.blocks.map((b) => b.block) : chat.turns.filter((t) => t.role === 'assistant').at(-1)?.blocks ?? []
  const phase = orchPhase(blocks, chat.live !== null)
  const words = state === 'wants-you' ? 'Waiting on you'
    : chat.live !== null ? (phase.kind === 'idle' ? 'Working' : outward(phase.label, `panel ${panelId}`).text)
    : chat.lastTurn !== undefined ? `${chat.lastTurn.kind === 'ok' ? 'Idle, last turn ended' : chat.lastTurn.kind === 'interrupted' ? 'Interrupted' : 'Stopped, last turn failed'} ${formatAgo(chat.lastTurn.at)}`
    : 'Idle'
  return <span className="focus__activity" data-focus-activity={state ?? 'none'} role="status">{words}</span>
}

/** M326. One agent on the task: its state and its name — the conversation shown when pressed. */
function AgentTab({ id, title, on, onPick }: { id: string; title: string; on: boolean; onPick: () => void }): JSX.Element {
  const state = useAgentState(id)
  const tone = state === 'wants-you' ? 'needs-you' : state === 'busy' || state === 'starting' ? TONE_WORKING : 'idle'
  return (
    <button type="button" role="tab" aria-selected={on} className={`focus__agent${on ? ' focus__agent--on' : ''}`} data-focus-agent={id} {...shellControl(onPick)}>
      <span className="status-dot" data-tone={tone} aria-hidden="true" />{title}
    </button>
  )
}

/**
 * The task's bound preview, as a SECOND guest on the preview's own partition
 * (the browser panel's, so its cookies are the same pane's). Created
 * imperatively for BrowserNode's reason — `<webview>` is not in React's
 * element table — and re-created only when the address changes. It reads
 * nothing out of the guest: reading a page is main's (`browser:read`), from
 * the panel on the canvas.
 */
function FocusPreview(p: { url: string; title: string; others: { i: number; label: string }[]; onPick: (i: number) => void; onShow: () => void }): JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const guestRef = useRef<HTMLElement & { reload?: () => void } | null>(null)
  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const el = document.createElement('webview') as HTMLElement & { reload?: () => void }
    el.className = 'focus__guest'
    el.setAttribute('partition', 'persist:tc-browser')
    el.setAttribute('src', p.url)
    const unmark = markFrom(host, MARKS.webPage)
    host.appendChild(el)
    guestRef.current = el
    return () => { guestRef.current = null; el.remove(); unmark() }
  }, [p.url])
  return (
    <div className="focus__preview" data-focus-preview={p.url}>
      <div className="focus__preview-bar">
        {p.others.length > 0 ? (
          <select className="orch__brief-input" aria-label="Which preview" onChange={(e) => p.onPick(Number(e.target.value))}>
            {p.others.map((o) => <option key={o.i} value={o.i}>{o.label}</option>)}
          </select>
        ) : <span className="orch__caption" title={p.url}>{p.title}</span>}
        <button type="button" className="orch__mini" data-focus-preview-reload {...shellControl(() => { try { guestRef.current?.reload?.() } catch { /* not attached yet */ } })}>Reload</button>
        <button type="button" className="orch__mini" {...shellControl(p.onShow)}>Open on canvas</button>
      </div>
      <div className="focus__preview-host" ref={hostRef} />
    </div>
  )
}
