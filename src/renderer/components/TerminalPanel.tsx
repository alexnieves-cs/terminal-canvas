import { memo, useEffect, useRef, useState, useSyncExternalStore, type JSX, type MouseEvent as ReactMouseEvent } from 'react'
import { shellControl } from '@renderer/shell/shell-control'
import { lastActiveWord, panelState } from '@renderer/panels/panel-state'
import type { PanelSession } from '@renderer/session/panel-session'
import type { DragState } from '@renderer/canvas/panel-interaction'
import type { WorldRect } from '@renderer/canvas/viewport'
import { noteStateWord, useLastActive } from '@renderer/session/last-active-store'
import { statePill } from '@renderer/panels/header-rest'
import { displayPath } from '@shared/display-path'
import { keystrokesBlocked, PAUSED_KEYS, PAUSED_LINE, type FrameVariant } from '@shared/exit-explain'
import { recoveryFrame, subscribeRecovery } from '@renderer/panels/recovery-store'
import { useAgentOwner, useAgentState } from '@renderer/session/agent-state-store'
import { useScrollbackTail } from '@renderer/session/scrollback-store'
import type { CardDetail } from '@renderer/canvas/card-detail'
import { useTierFade } from '@renderer/canvas/tier-fade'
import type { AgentState } from '@shared/types'
import { CLOSE_PANEL_FACT } from '@shared/persistence'
import { FarTitle, PanelFrame } from './PanelFrame'
import { KindTerminal } from '@renderer/icons'
import { agentHeader } from '@renderer/shell/rail-rows'
import { terminalBaseName } from '@renderer/palette/panel-name'

export interface TerminalPanelProps {
  session: PanelSession
  /**
   * The registry's version counter, unused directly in this component's body.
   * It exists purely so `memo`'s shallow prop comparison can see that the
   * session changed: the registry mutates `session` (and everything it owns)
   * IN PLACE and `registry.get(id)` returns the same object reference
   * forever, so `session` alone is always "equal" to memo, no matter how
   * many times its tier/status/spawned flags flip underneath it. Passing the
   * version scalar down forces a re-render exactly when one of those fields
   * actually changed — and no more often, since version only bumps on
   * status/tier/focus/exit events (never on 16ms-batched PTY data, never on
   * pointer moves), which is what keeps the memo doing its job of blocking
   * the 60Hz pan/zoom cascade.
   */
  version: number
  rect: WorldRect
  /** Paint order, rendered as style.zIndex — see the note on Panel.z. */
  z: number
  /**
   * The user's name for this panel, if they set one. A prop rather than a
   * field on PanelSession because it is LAYOUT — it belongs to the id, it
   * survives a relaunch, and a panel that never spawned can have one.
   * Passing it as a prop also means memo sees it change; the session is
   * mutated in place and would not.
   */
  title?: string
  /**
   * M405 (D2). The name an UNTITLED terminal reads by — its place, with an
   * ordinal where two read alike (`terminalNames`, computed over the whole
   * canvas by the caller, the one thing this panel cannot see). Absent: the
   * place without an ordinal. Never written back into `title`: a default is
   * not a name the person gave.
   */
  defaultTitle?: string
  /** M405 (D2). Rename in place from the rim; absent in the merged view. */
  onRename?: (id: string, name: string) => void
  /** M57. How the card draws at this zoom; `tail` is the only tier with terminal text. */
  cardDetail?: CardDetail
  /**
   * M106. Flip Terminals: the far-view SUMMARY over the body whatever the tier.
   * A prop rather than `CardDetailContext`, which only reaches a CARDED panel
   * (`live` renders the slot, never the card) — the first flip.1 passed on two
   * dormant panels and a running terminal on screen did not turn over at all.
   * The slot detaching is what a tier change already does; the session is
   * untouched (two lifetimes, not one).
   */
  flipped?: boolean
  selected: boolean
  onSelect: (id: string, additive?: boolean) => void
  onFocus: (id: string) => void
  /**
   * Starts a move or resize gesture. `originWorld` is handed up in CLIENT
   * coordinates: only the canvas knows the viewport, so it does the
   * conversion to world space before the gesture begins.
   */
  onBeginDrag: (state: DragState) => void
  /** Called once the retained host is in the document, so it can be opened. */
  onSlotMount: (id: string) => void
  /** Called before the host leaves the document, so its context can be freed. */
  onSlotUnmount: (id: string) => void
  /** Close this panel for good: the canvas disposes its session and drops it. */
  onClose: (id: string) => void
  /** M74. Open this claude session as a chat. Shown only when it can apply (an agent spec, no live process). */
  onOpenAsChat?: (id: string) => void
  /** True only for a newly created panel, never for an LOD remount. */
  entering: boolean
  /** M272. Paint-only demote / wake; never a size change. */
  demoting?: boolean
  waking?: boolean
  /** Clears the one-shot entry marker once its wrapper animation finishes. */
  onEntryEnd: (id: string) => void
  /**
   * M14's merged view: this panel is being shown inside another workspace's
   * lane, so its geometry belongs to a record this canvas does not own.
   *
   * Suppresses the close button and the resize handles — the two affordances
   * that would otherwise promise a verb the canvas refuses (Canvas.tsx gates
   * onClosePanel and onBeginDrag on the same flag, which is the authority).
   * Rendering them inert would be worse than not rendering them: a × that
   * does nothing reads as the app being broken, where an absent one reads as
   * the read-only view it is. A prop rather than a read inside this component
   * for the reason `glow` and `version` are props — memo's shallow compare
   * has to SEE it change, or a panel would keep its × after the toggle.
   */
  readOnly?: boolean
  openingContext?: string
  onContextPasted?: (id: string) => void
  /**
   * Whether the agent.glow setting is on. A prop rather than a read inside
   * this component, because memo's shallow compare has to SEE it change —
   * the same reason `version` and `title` are props.
   */
  glow: boolean
  /** M410. A neighbour above covers the rim: the name strip draws inside the frame's top (panels.ts's `rimCoveredIds`). */
  rimInset?: boolean
  /**
   * Begins a link drag from one of this panel's four port handles (M35).
   * PORT_MIN_SCALE visibility is NOT gated here by a `scale` prop — see
   * PanelPorts.tsx's own comment and the `.canvas--ports-hidden` class in
   * styles.css. Threading `viewport.scale` through this memoized component
   * would make it a changed prop on every frame of a zoom (`zoomAt`),
   * defeating `memo` for every panel on every zoom frame — the same 60Hz
   * cascade `version`/`title`/`glow` are props specifically to survive.
   */
  onBeginLink: (panelId: string, event: ReactMouseEvent) => void
  /**
   * Whether an in-flight link draw would land on THIS panel if released now
   * (M35). A prop, computed once in Canvas from `linkDraw.state?.target`,
   * for the same reason `glow`/`version`/`title` all are: memo's shallow
   * compare has to SEE it change, or the ring would stick to whichever panel
   * happened to be the target when this component last rendered for some
   * other reason.
   *
   * REQUIRED, not optional-with-default, on `onBeginLink`'s own precedent
   * one field up: that prop was added by this same milestone and is
   * required, so an optional sibling here is the inconsistency. Task 7
   * copies this shape onto ReviewNode/FileNode/JiraNode/ToolboxNode, and
   * optional there means a missed `linkTarget={...}` compiles clean and
   * yields "the ring never appears for review nodes" — a feature that reads
   * as unbuilt. Required makes a missed prop four compile errors at the one
   * place that builds those call sites, `PanelRow.agent`'s own lesson.
   */
  linkTarget: boolean
}

export const CARD_LINES = 6

/** How long a close stays armed before it forgets it was ever asked. */
const CONFIRM_CLOSE_MS = 3000

function TerminalPanelImpl({
  session, rect, z, title, defaultTitle, onRename, cardDetail, flipped = false, selected, onSelect, onFocus, onBeginDrag, onSlotMount, onSlotUnmount,
  onClose, glow, entering, demoting, waking, onEntryEnd, readOnly = false, openingContext, onContextPasted,
  onBeginLink, linkTarget, onOpenAsChat, rimInset
}: TerminalPanelProps): JSX.Element {
  const slotRef = useRef<HTMLDivElement>(null)
  // M1120. Lent to another screen, its terminal is there; the panel draws its card and keeps its hands off.
  const live = session.tier === 'live' && !session.lent
  const { lentSeq } = session
  // Per-panel subscription, not registry.version(): a CPU reading changes
  // independently and must never redraw the rest of the canvas.

  // Subscribed per id, so an agent's state change re-renders this panel and
  // no other. Deliberately NOT routed through registry.version(), which
  // ignores PTY data on purpose so a chatty agent cannot drive the canvas at
  // 60Hz — see agent-state-store.ts.
  const agentState = useAgentState(session.id)
  const agentOwner = useAgentOwner(session.id)
  // R-034. The recovery frame is painted by this panel. A string snapshot, so
  // a host sample that does not change this id does not redraw it.
  const variant = useSyncExternalStore(
    subscribeRecovery,
    () => recoveryFrame(session.id),
    () => recoveryFrame(session.id)
  )
  const blockKeys = keystrokesBlocked(variant)
  const agentClass = glow && agentState ? ` panel--agent-${agentState}` : ''
  // M63. The one state word for this panel, applied to the pill, the card's
  // state line, the summary tier, the block tier and the frame's edge.
  const shown = panelState({ kind: 'terminal', status: session.status, dormant: session.dormant }, agentState)
  // M258. The last-active store stamps a time only on an OBSERVED change of
  // word; a remount on a tier change re-notes the same word and stamps nothing.
  useEffect(() => { noteStateWord(session.id, shown.word) }, [session.id, shown.word])
  // R-016. The duration is a sibling of the state word. The first observation
  // has no time, and statePill then returns the word — that sibling stays off
  // so the word is not painted twice.
  const lastAt = useLastActive(session.id)
  const pill = statePill(shown.word, lastAt === undefined ? null : Math.max(0, Date.now() - lastAt))
  const cwd = session.status.kind === 'running' && session.status.cwd !== '' ? session.status.cwd : session.spec.cwd
  const pathShown = cwd === '' ? undefined : displayPath(cwd)
  const [branch, setBranch] = useState<string | null>(null)
  useEffect(() => {
    if (cwd === '') { setBranch(null); return }
    let live = true
    const status = window.canvas?.git?.status
    if (typeof status !== 'function') { setBranch(null); return }
    void status(cwd).then((st) => {
      if (live) setBranch(st.kind === 'status' && st.branch !== '' ? st.branch : null)
    }).catch(() => { if (live) setBranch(null) })
    return () => { live = false }
  }, [cwd])
  useEffect(() => {
    if (openingContext === undefined || session.status.kind !== 'running') return
    session.handle.paste(openingContext)
    onContextPasted?.(session.id)
  }, [openingContext, onContextPasted, session])

  // Arming lives in the view, not the session, so a panel that arms and is
  // then demoted (scrolled off screen) unmounts and forgets. That is the
  // intended reading: the confirmation is about the click you just made, not a
  // state the panel carries around.
  const [arming, setArming] = useState(false)
  const armTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Cleared on unmount, and this component unmounts on every demotion — a
  // timer left running would call setArming on a gone component.
  useEffect(() => () => {
    if (armTimerRef.current !== null) clearTimeout(armTimerRef.current)
  }, [])

  const running = session.status.kind === 'running' || session.status.kind === 'starting'

  const handleClose = (event: ReactMouseEvent): void => {
    event.stopPropagation()
    event.preventDefault()
    // Idle and exited panels have nothing to lose, so they close outright.
    // A live process asks once — but only once, and without a modal: a dialog
    // on every close trains you to click through the one that mattered.
    if (!running || arming) {
      if (armTimerRef.current !== null) clearTimeout(armTimerRef.current)
      armTimerRef.current = null
      onClose(session.id)
      return
    }
    setArming(true)
    armTimerRef.current = setTimeout(() => {
      armTimerRef.current = null
      setArming(false)
    }, CONFIRM_CLOSE_MS)
  }

  useEffect(() => {
    const slot = slotRef.current
    if (!slot || !live) return

    // Order matters: the host must be IN the document before the registry
    // opens a terminal against it, because open() measures a laid-out node.
    slot.appendChild(session.handle.host)
    onSlotMount(session.id)

    // Cleanup frees the WebGL context and removes the node. It does NOT kill
    // or dispose anything: this component unmounting means the panel scrolled
    // off screen, not that the panel is going away.
    return () => {
      onSlotUnmount(session.id)
      if (session.handle.host.parentNode === slot) slot.removeChild(session.handle.host)
    }
  }, [live, lentSeq, session.id, session.handle.host, onSlotMount, onSlotUnmount])

  // M44. The honest label, computed once and used for BOTH the title span
  // below and the panel's screen-reader name — same chain, one source.
  // M405 (D2): an untitled terminal leads with its PLACE (`terminalBaseName`),
  // so eight shells stop reading as eight `/bin/zsh`; the command and the
  // full path move to the tooltip, the path rule's `title`.
  const resolvedCommand =
    (session.status.kind === 'running' ? session.status.command : undefined) ??
    session.spec.command ??
    'login shell'
  const panelLabel = title ?? defaultTitle ?? terminalBaseName(session.spec) ?? resolvedCommand
  // M407: a TITLED terminal keeps the fact too — its full title (M106: the
  // tooltip is where a clipped title is read whole) and then what runs where.
  const whereHint = `${resolvedCommand} in ${session.status.kind === 'running' && session.status.cwd !== '' ? session.status.cwd : session.spec.cwd}`
  const titleHint = title !== undefined ? `${title} — ${whereHint}` : whereHint
  // M170. The chat's header line for an agent terminal; null for a plain shell.
  const agentLine = agentHeader(session.spec)

  return (
    <PanelFrame
      owner={agentOwner}
      id={session.id}
      kind="terminal"
      rect={rect}
      z={z}
      selected={selected}
      linkTarget={linkTarget}
      readOnly={readOnly}
      className={`${agentClass}${rimInset === true ? ' pf--rim-inset' : ''}`.trim()}
      // M44. A named group for a screen reader; the kind rides the label so
      // "claude — terminal" reads as one thing rather than an anonymous div.
      rootAttrs={{ role: 'group', 'aria-label': `${panelLabel}, terminal`, 'data-agent-state': glow ? agentState : undefined, 'data-tone': shown.tone, 'data-dormant': !live && !session.spawned && session.dormant ? '' : undefined, 'data-far-card': !live || flipped ? '' : undefined, 'data-live-slot': live && !flipped ? '' : undefined }}
      title={panelLabel}
      titleHint={titleHint}
      headerPath={pathShown?.short}
      headerPathTitle={pathShown?.full}
      headerBranch={branch ?? undefined}
      onRename={readOnly || onRename === undefined ? undefined : (name) => onRename(session.id, name)}
      agentGlyph={session.spec.agent !== undefined}
      agentState={glow ? agentState : undefined}
      motion={{ entering, demoting, waking, onEntryEnd }}
      onSelect={onSelect}
      onBeginDrag={onBeginDrag}
      onBeginLink={onBeginLink}
      // onMouseDown rather than onClick, so it runs in the same phase as
      // every other panel interaction and beats the chrome's own drag start.
      close={readOnly ? null : { armed: arming, onMouseDown: handleClose, title: arming ? `Click again to end this process. ${CLOSE_PANEL_FACT}` : running ? `Close panel. ${CLOSE_PANEL_FACT}` : 'Close panel', label: arming ? 'Click again to end this process' : 'Close panel', armedText: 'kill?' }}
      chrome={<>
        {/* M170. An agent terminal wears the chat's header line (the same builder,
            rail-rows.ts's chatHeaderLine through agentHeader): a person cannot tell
            a conversation from an agent terminal by its frame, only by its body. */}
        {agentLine !== null && <span className="pf__summary" data-agent-header title={agentLine}>{agentLine}</span>}
        {/*
          M20. The permission mode the panel was STARTED in, and only ever
          that: read off the session's own spec, which is the spec that
          reached pty.create, never off the panel the canvas holds.

          Only permissionMode earns a place in the chrome. Effort and model are
          inspector rows because they change what an agent costs and how well
          it does; a permission mode changes what it is allowed to DO to the
          user's machine, and `bypassPermissions` on a panel scrolled off
          screen is the one fact this canvas must never make someone hunt for.
          Rendered only when set — a login shell has no mode, and a chip that
          said "default" on every panel would be noise on the one surface that
          has to stay scannable.
        */}
        {session.spec.agentOptions?.permissionMode !== undefined && (
          <span
            className="panel__mode"
            data-permission-mode={session.spec.agentOptions.permissionMode}
            title={`Started with --permission-mode ${session.spec.agentOptions.permissionMode}`}
          >
            {session.spec.agentOptions.permissionMode}
          </span>
        )}
        {session.spec.agentOptions?.sandbox !== undefined && (
          <span
            className="panel__mode"
            data-sandbox={session.spec.agentOptions.sandbox}
            title={`Started with --sandbox ${session.spec.agentOptions.sandbox}`}
          >
            {session.spec.agentOptions.sandbox}
          </span>
        )}
        {/* M410. The word's TEXT in its own span, so a long one (an error
            sentence) can ellipsise inside the badge — a flex container's bare
            text node cannot — with the whole sentence in the title. */}
        <span className="badge pf__word" data-tone={shown.tone} data-state-word title={shown.word}><span className="pf__word-text">{shown.word}</span></span>
        {pill !== shown.word && <span className="pf__duration" data-state-duration title={pill}>{pill.slice(shown.word.length)}</span>}
        {/* M74. Never a control that cannot work: shown only for a claude
            session whose process is not live (one front-end at a time). A
            LABELLED word after the pill, the row's own control slot. */}
        {onOpenAsChat !== undefined && session.spec.agent === 'claude-code' && session.status.kind !== 'running' && !readOnly && (
          <button type="button" className="pf__verb pf__verb--word" data-open-as-chat title="Open as chat: the same session, rendered as a transcript" aria-label="Open as chat"
            {...shellControl(() => onOpenAsChat(session.id))}>to chat</button>
        )}
      </>}
    >


      {live && !flipped ? (
        <div
          className="pf__body panel__slot"
          // The marker shouldYieldWheel's rule 3 looks for. It is on the SLOT
          // rather than on .panel because a carded panel has no terminal to
          // hand a wheel to — the "requiring the slot" clause rule 3 already
          // documented, now expressed as a fact each kind states about itself.
          data-scroll-host
          ref={slotRef}
          onMouseDown={(event) => {
            // Chrome selects; body focuses and falls through to xterm. No
            // preventDefault: M3 needed it because pointer-events:none stopped
            // xterm from focusing itself, so the browser's default action
            // would have cleared focus to <body>. With correction, xterm
            // receives the (corrected) event and manages its own focus.
            event.stopPropagation()
            onFocus(session.id)
          }}
          onKeyDownCapture={blockKeys ? stopKey : undefined}
          onBeforeInputCapture={blockKeys ? stopKey : undefined}
          onPasteCapture={blockKeys ? stopKey : undefined}
        >
          <RecoveryWell variant={variant} />
        </div>
      ) : (
        <PanelCard session={session} agentState={glow ? agentState : undefined} detail={flipped ? 'summary' : cardDetail ?? 'tail'} title={panelLabel} state={agentState} shown={shown} variant={variant} />
      )}

    </PanelFrame>
  )
}

/** A key aimed at a paused well never reaches xterm. Capture, so the textarea is not the first listener. */
function stopKey(event: { preventDefault(): void; stopPropagation(): void }): void {
  event.preventDefault()
  event.stopPropagation()
}

function RecoveryWell({ variant }: { variant: FrameVariant }): JSX.Element | null {
  if (variant === 'paused') {
    return (
      <article className="recovery-frame" data-recovery-frame="paused" data-keys-blocked="" data-tone="needs-you">
        <p className="recovery-frame__line">{PAUSED_LINE}</p>
        <p className="recovery-frame__keys">{PAUSED_KEYS}</p>
      </article>
    )
  }
  if (variant === 'reattaching') {
    return (
      <article className="recovery-frame" data-recovery-frame="reattaching" data-recovery-skeleton="" data-tone="starting" aria-busy="true">
        <span className="recovery-skeleton" />
        <span className="recovery-skeleton" />
        <span className="recovery-skeleton" />
      </article>
    )
  }
  return null
}

function PanelCard({ session, agentState, detail, title, state, shown, variant }: {
  session: PanelSession
  agentState?: AgentState
  detail: CardDetail
  title: string
  state?: AgentState
  /** M63. The one state word and tone. */
  shown: { word: string; tone: string }
  variant: FrameVariant
}): JSX.Element {
  const lines = session.spawned ? session.handle.tail(CARD_LINES) : []
  // M39. A DORMANT panel has no buffer — that is every panel on the canvas the
  // moment the app relaunches — so its card asks main for the durable log's
  // tail, once, through a store that never bumps registry.version(). A
  // spawned panel keeps reading its own xterm buffer, the live truth.
  const recorded = useScrollbackTail(session.id, !session.spawned && session.dormant)
  // M258. `paused 3m` from an observed time only; absent says nothing.
  const lastAt = useLastActive(session.id)
  const since = lastActiveWord({ at: lastAt, now: Date.now(), tone: shown.tone })
  const sinceChip = since === undefined ? null : <span className="panel__card-since" data-last-active>{since}</span>
  const leaving = useTierFade(detail)
  // Zoom crossfade: one renderer for any tier, so the tier being LEFT can be
  // drawn as an absolutely positioned ghost over the incoming one.
  // M57. Semantic zoom: the card becomes LESS as the camera pulls away.
  // `summary` and `block` draw from facts the Panel holds (title, agent
  // state, cost) plus at most one line, so a dormant panel with no buffer has
  // the same four tiers as a live one. The `tail` markup stays
  // byte-identical: three checks read .panel__card-idle.
  const renderTier = (d: CardDetail): JSX.Element => (
    d === 'cluster' ? (
      <div className="panel__card-cluster" data-card-cluster data-tone={shown.tone} />
    ) : d === 'block' ? (
        <div className={`panel__card-block${state ? ` panel__card-block--${state}` : ''}`} data-card-block data-tone={shown.tone}>
          <span className="panel__card-block-title" title={typeof title === 'string' ? title : undefined}><FarTitle title={title} /></span>
        </div>
      ) : d === 'summary' ? (
        <div className="panel__card-summary" data-card-summary data-tone={shown.tone}>
          {/* M166. The terminal's glyph: at a fifth of the size a card is a light with a name. */}
          <span className="panel__card-summary-glyph" aria-hidden="true"><KindTerminal /></span>
          <div className="panel__card-summary-title" title={title}><FarTitle title={title} /></div>
          {/* The same affordance element the tail tier renders, with the same
              exact text: an unstarted panel's summary IS "not started", and
              three checks read this element wherever the camera is. */}
          <div className="panel__card-summary-state" data-tone={shown.tone}>{shown.word}</div>
          {!session.spawned && <div className="panel__card-idle">click to start</div>}
        </div>
      ) : session.spawned ? (
        <>
          {sinceChip}
          {lines.map((line, i) => (
            <div className="panel__card-line" key={i}>{line}</div>
          ))}
        </>
      ) : (
        /* M258. A dormant card is a COMPRESSED SUMMARY: this group is the
           visible card, and the frame around it is a dashed ghost of the
           panel's footprint (styles.css). Visual only — the stored rect is
           untouched and nothing here reaches a session. */
        <div className="panel__card-dormant" data-card-dormant>
          {sinceChip}
          {/* What the panel showed before the app last quit, above the
              affordance rather than instead of it: the lines say what this
              panel was doing, the prompt says how to resume it. Nothing
              renders while the tail is unanswered or empty, so a card never
              flashes a blank block. */}
          {session.dormant && recorded !== undefined && recorded.length > 0 &&
            recorded.map((line, i) => (
              <div className="panel__card-line panel__card-line--recorded" key={`r${i}`} data-recorded>{line}</div>
            ))}
          {/* A dormant panel is a restored one waiting for permission, not an
              unvisited one waiting for the camera. Saying "not started" for
              both would hide the only affordance the restored canvas has. */}
          {/* M63. The state WORD, chrome-sized and tone-coloured, then the
              affordance — whose text stays byte-identical for the checks
              that read it. The 32px headline is gone: the loudest text on a
              card is the agent's own tail. */}
          {/* Every unspawned card wakes on click — a restored one and one
              the camera never reached alike — so the affordance is the same
              sentence for both; the pill in the chrome is what tells them
              apart. (A word line here said it a second time on one frame.) */}
          {/* M178 (F.19): the sentence before the verb — an asleep card with no tail is not a blank. */}
          {session.dormant && (recorded === undefined || recorded.length === 0) && <div className="panel__card-sentence">asleep, with nothing recorded before the last quit</div>}
          <div className="panel__card-idle" data-tone={shown.tone}>click to start</div>
        </div>
      )
  )
  return (
    <div
      // The card carries the state too. A glow that reached only live panels
      // would be invisible exactly when it matters: LIVE_BUDGET caps live
      // panels at eight, so on the twelve-panel canvas this feature exists
      // for, most of what wants you is a card.
      className={`pf__body panel__card${agentState ? ` panel__card--agent-${agentState}` : ''}${detail === 'tail' ? '' : ` panel__card--${detail}`}`}
      data-card-detail={detail}
      data-tier-fading={leaving !== null ? '' : undefined}
    >
      {/* M57. Semantic zoom: the card becomes LESS as the camera pulls
          away. `summary` and `block` draw from facts the Panel holds (title,
          agent state, cost) plus at most one line, so a dormant panel with
          no buffer has the same three tiers as a live one. The `tail` markup
          below stays byte-identical: three checks read .panel__card-idle. */}
      {renderTier(detail)}
      <RecoveryWell variant={variant} />
      {leaving !== null && (
        // After the live tier so a querySelector finds the live copy first;
        // inert and aria-hidden so the fading copy is never a target.
        <div className={`tier-ghost tier-ghost--${leaving}`} aria-hidden="true" inert={true} data-tier-ghost>{renderTier(leaving)}</div>
      )}
    </div>
  )
}




// Memoized because Canvas re-renders far more often than a panel changes:
// it re-renders on every mousemove for the HUD cursor, and a 60Hz cascade
// into panels backed by WebGL contexts is a frame-rate cliff. The default shallow
// comparator is sound specifically because `version` is in the props object
// (see the doc comment on TerminalPanelProps.version above) even though the
// component body never reads it — without it every prop here is identity- or
// value-stable across a registry mutation, and memo would never let a tier
// or status change through.
export const TerminalPanel = memo(TerminalPanelImpl)
