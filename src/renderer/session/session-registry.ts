import type { PanelId, PtyCreateResult, PtyDataChunk, PtyExitInfo } from '@shared/types'
import type { AgentKind } from '@shared/cost'
import type { Tier } from '@renderer/canvas/lod'
import type { PanelSession, PanelSpecTemplate, SessionFactory, TerminalOptions } from './panel-session'
import { createKeyedListeners } from './keyed-listeners'
import { getAgentAsk, getAgentState, onAgentAsk, onAgentTransition } from './agent-state-store'
import { ANSWERED_AFTER_MS, isTerminalReply, unsentAfter, type Outgoing, type ReleaseAnswer } from './hands'
import { FULL_SCROLLBACK, RATIONED_SCROLLBACK, rationPlan } from './memory-ration'

/**
 * Owns every panel's session for the lifetime of the renderer.
 *
 * Deliberately free of React and of window/document: the bridge and the
 * terminal factory are injected, which is what lets verify:registry drive the
 * whole lifecycle under plain node with fakes.
 */

export interface Bridge {
  pty: {
    create(spec: {
      panelId: PanelId
      cwd: string
      /** Absent means "the login shell"; main resolves it. See PanelSpec. */
      command?: string
      args: string[]
      /** Which integrated agent CLI this launches. */
      agent?: AgentKind
      /** M147. Overrides over the login environment; absent stays absent. */
      env?: Record<string, string>
      cols: number
      rows: number
    }): Promise<PtyCreateResult>
    write(req: { panelId: PanelId; data: string }): Promise<void>
    resize(req: { panelId: PanelId; cols: number; rows: number }): Promise<void>
    kill(panelId: PanelId): Promise<void>
    onData(listener: (chunk: PtyDataChunk) => void): () => void
    onExit(listener: (info: PtyExitInfo) => void): () => void
  }
}

export interface Registry {
  ensure(id: PanelId, spec: PanelSpecTemplate, options?: { dormant?: boolean }): PanelSession
  get(id: PanelId): PanelSession | undefined
  all(): PanelSession[]
  applyTiers(tiers: Record<PanelId, Tier>): void
  /** Called by the view AFTER it puts handle.host into the document. */
  attachSlot(id: PanelId): void
  /** Called by the view's cleanup, before the host leaves the document. */
  detachSlot(id: PanelId): void
  /** Re-fit after the panel's box changed, and send at most one pty:resize. */
  refit(id: PanelId): void
  focus(id: PanelId): void
  /**
   * Route keyboard input from a selected, live terminal to every id in this
   * set. An empty set restores the ordinary one-focused-panel route.
   *
   * This is deliberately ids, not a second PTY API: the registry remains the
   * only renderer owner of pty:write, and dormant or exited sessions are
   * skipped rather than created or revived.
   */
  setInputTargets(ids: readonly PanelId[]): void
  lastFocusedAt(): Record<PanelId, number>
  /**
   * Clear dormancy and, if the slot is already attached, spawn. Called when
   * the user clicks a restored panel — via onSelectPanel, not onFocusPanel: a
   * carded panel has no .panel__slot and therefore no focus handler at all.
   */
  wake(id: PanelId): void
  version(): number
  /** version() without the tier changes: a tier is one panel's news, the rest may be anyone's (M1021). */
  statusVersion(): number
  /**
   * M44. Fan a partial of xterm options across every session's terminal —
   * live and detached — and store it so sessions created later inherit it.
   * The shared mechanism the accessibility screen-reader toggle, M45's theme
   * and M49's font size all use rather than each writing a one-off loop.
   */
  applyTerminalOptions(options: TerminalOptions): void
  /**
   * M49. The global font size and the per-panel overrides, resolved HERE
   * into each session's effective size: a session without an override takes
   * the global, an override survives a global change, a session created
   * later inherits its effective size at creation (so its first fit is the
   * right one — no fit at 13 and then a refit), and each LIVE session is
   * refitted once per call, which sends at most one pty:resize. A font size
   * is a resize wearing a hat: bigger cells mean fewer columns, a SIGWINCH,
   * a full-screen TUI repainting — so this is a commit, never a live stream.
   * ZOOM IS NOT FONT SIZE: the camera's scale is invisible to the fit, and
   * nothing here reaches for it.
   */
  setFontSizes(sizes: { global: number; overrides: Record<string, number> }): void
  /**
   * Advance version() and notify, and do nothing else.
   *
   * Exists for exactly one caller: restart, which calls ensure() from an EVENT
   * HANDLER rather than during render. ensure() deliberately does not bump —
   * see its own comment: it normally runs while Canvas renders, and notifying a
   * useSyncExternalStore subscriber mid-render makes React warn about updating
   * one component while rendering another. Outside render that protection
   * becomes a gap: nothing re-renders, so the new handle's host is never
   * mounted and the restarted panel shows nothing at all, with no error.
   *
   * focus(id) would also bump, and is the tempting one-liner — but it sets
   * lastFocusedAt and calls handle.focus(), moving the keyboard. A shell
   * control that moves focus violates the rule shell-control.ts exists to
   * enforce, and it fails silently: the panel looks right and the user's next
   * keystroke goes somewhere they did not choose.
   */
  bumpVersion(): void
  /**
   * Stamp lastFocusedAt with now(), advance version() and notify — and do
   * nothing else. In particular NOT handle.focus().
   *
   * Three near-identical members now sit here, and the difference between them
   * is the whole point: bumpVersion says "re-render", touch says "this session
   * is recently WANTED", focus says "the keyboard is here now". Restart needs
   * the first two and must not have the third — it is driven from shell
   * controls (the inspector's button, the rail's row), and a shell control that
   * moves DOM focus violates the rule shell-control.ts exists to enforce, and
   * fails silently: the panel looks right and the user's next keystroke goes
   * somewhere they did not choose.
   *
   * Why the stamp matters at all: assignTiers fills its LIVE_BUDGET slots in
   * lastFocusedAt order, and ensure() mints a session at 0 — so a restarted
   * panel joins at the BACK of the eviction queue and is the first candidate
   * denied a slot on a canvas already at budget. attachSlot is the only caller
   * of spawn(), so being denied means the restart killed and never respawned:
   * the panel becomes a card and the Restart control immediately greys out
   * reading "has not started yet", denying the thing the user just did.
   * verify:registry 25.
   */
  touch(id: PanelId): void
  /**
   * M508 (backlog #64). Trim the scrollback of every session nobody has
   * looked at for RATION_AFTER_MS, and return the ids it trimmed.
   *
   * The first registry operation that changes a Terminal's contents —
   * detachSlot explicitly never does — and it is a configure, never a
   * dispose: the Terminal, the PTY and the process all stay, and the last
   * screen survives because xterm drops the OLDEST rows first. A live session
   * is never trimmed, and going live restores the full buffer before the
   * terminal is shown (setTier). No bump: nothing a render reads changed.
   * verify:registry mem.*.
   */
  rationMemory(): PanelId[]
  subscribe(listener: () => void): () => void
  /**
   * Observe an actual process exit after the registry has recorded it. #24
   * uses this for auditable automations rather than a second raw bridge
   * subscription, so the action and every rendered status agree on the same
   * event ordering.
   */
  onExit(listener: (info: PtyExitInfo) => void): () => void
  /**
   * M1120. Show this session's one terminal in `slot` instead of in its panel.
   * Its grid stays as it is, so the process sees no resize, going or coming
   * back. The panel draws its card until the returned function gives it back;
   * the newest borrower has it, and an older one's give-back does nothing.
   * Null when there is nothing to show yet (it never started).
   */
  lend(id: PanelId, slot: HTMLElement): (() => void) | null
  /** M1120. The slot it is lent to changed size. */
  resize(id: PanelId, slot: HTMLElement): void
  /**
   * M1120. Start a session whose panel is not on screen, with the grid a panel
   * of this size gives it. Never one that is dormant: a person wakes those.
   */
  start(id: PanelId, box: { width: number; height: number }): void
  /** M1120. A person takes it over: from here only they type into it. False when nothing is running yet, or any more. */
  hold(id: PanelId): boolean
  /** M1120. Hand it back, and put in what waited. `anyway` skips the question about unsent words. */
  release(id: PanelId, options?: { anyway?: boolean }): ReleaseAnswer
  /** M1120. How many messages wait for the person to hand it back. */
  waiting(id: PanelId): number
  /**
   * M1120. Paste a message to this one terminal and press Enter. It waits while
   * a person has the terminal, while it is starting, and while its agent is
   * asking something: that Enter would answer the question. `half-typed`:
   * nobody has it, but unsent words are on its line and would be sent with it.
   */
  tell(id: PanelId, text: string): 'sent' | 'waiting' | 'half-typed' | 'not-running'
  /** M1120. Is it asking something a person has not answered? A message told to it would answer it. */
  asking(id: PanelId): boolean
  /** M1120. Does a message of several lines wait because its agent would read each as its own? */
  inLines(id: PanelId): boolean
  /** M1120. Has it started, and is it reading? What it is told before then waits. */
  ready(id: PanelId): boolean
  /** M1120. A person says that what waits may go in now, whatever is being asked or on its line. */
  sendNow(id: PanelId): void
  /** M1120. Messages that waited for a program that then ended or was closed. Kept until somebody has seen them. */
  undelivered(id: PanelId): readonly string[]
  forgetUndelivered(id: PanelId): void
  /** M1120. The person's own paste. False when the terminal is on screen only to be watched. */
  pasteByHand(id: PanelId, text: string): boolean
  /** M1121. Called after output for this panel is in its buffer. Costs nothing for a panel nobody listens to. */
  onOutput(id: PanelId, listener: () => void): () => void
  /**
   * Close one panel: free its terminal and kill its process. One of exactly
   * TWO places pty.kill is called in the renderer, the other being disposeAll.
   * Tiering must never reach either.
   *
   * Returns the kill's promise rather than discarding it, and that is M8c's
   * one change here. Restart is dispose-then-ensure at the same id, and under
   * tmux the destroy MUST complete before the respawn or `new-session -A`
   * reattaches to the very session the restart meant to replace. That ordering
   * happens to hold today anyway — ipcMain.handle(PTY_KILL) is synchronous
   * down to an execFileSync — but every link in that chain is incidental to
   * this file, and the failure it guards is completely silent: the restart
   * appears to do nothing at all. Returning the promise makes the ordering a
   * property of the caller that needs it. The four call sites that do not
   * respawn ignore the result, correctly.
   */
  dispose(id: PanelId): Promise<void>
  /**
   * Kill EVERY panel's process. Since M4c this has no production call site:
   * renderer teardown used to call it from a `beforeunload` listener, and
   * that listener is exactly what destroyed every tmux session on Cmd+R (see
   * Canvas.tsx, where the comment now stands in its place). Teardown is
   * main's job — window-lifecycle.ts detaches, before-quit kills. Kept
   * because "kill everything this renderer owns" is still the honest meaning
   * of the second pty.kill call site, and verify:registry 12 still pins it;
   * do not wire it back onto unload.
   */
  disposeAll(): void
}

export interface RegistryDeps {
  bridge: Bridge
  factory: SessionFactory
  now?: () => number
  /** M1120. How long a program that just started must be quiet before it is told anything. */
  settleMs?: number
  /** M1120. How long after a person's last key a message may follow it. */
  afterKeyMs?: number
}

/** Between a pasted message and its Enter. An agent that reads both in one go takes the Enter as part of the paste. */
export const ENTER_AFTER_MS = 120
/** Right behind a key, a message is read as part of it: Escape and a letter are Option and that letter. */
const AFTER_KEY_MS = 500
/** A starting program prints, then sets up its line, then waits. Told sooner, a message of two lines is read as two. */
const SETTLE_MS = 500
/** One that never stops printing is not waited for any longer than this. */
const SETTLE_MOST_MS = 5000

export function createRegistry(deps: RegistryDeps): Registry {
  const { bridge, factory } = deps
  const now = deps.now ?? (() => Date.now())

  const sessions = new Map<PanelId, PanelSession>()
  const listeners = new Set<() => void>()
  const exitListeners = new Set<(info: PtyExitInfo) => void>()
  let inputTargets = new Set<PanelId>()
  // M1120. What is waiting to be put into each terminal, and the Enter still to press after a message.
  const outboxes = new Map<PanelId, Outgoing[]>()
  const settling = new Map<PanelId, { timer?: ReturnType<typeof setTimeout>; since?: number }>()
  const keyed = new Map<PanelId, number>()
  const pauses = new Map<PanelId, ReturnType<typeof setTimeout>>()
  /** A message of more than one line, for an agent that would still read each as its own. */
  const inLines = new Set<PanelId>()
  /** Pasted by a person into one that has not started. */
  const early = new WeakMap<PanelSession, string[]>()
  const enters = new Map<PanelId, { text: string; timer: ReturnType<typeof setTimeout>; press: () => void }>()
  /** Agents that asked something nobody has answered yet: a new object for each question. `said` is false for a bell alone, and `line` is how much was typed when it opened. `keyed`: one key that may be its answer. */
  const questions = new Map<PanelId, { said: boolean; line: number; keyed?: boolean }>()
  const undelivered = new Map<PanelId, string[]>()
  const NONE: readonly string[] = []
  const outputs = createKeyedListeners<PanelId>()
  // M44. The current xterm options, accumulated across applyTerminalOptions
  // calls and applied to every session created afterwards — so the fan-out is
  // a genuine "all terminals, present and future", the shape M45's theme and
  // M49's font size both reuse.
  let terminalOptions: TerminalOptions = {}
  // M49. The resolved font sizes, so ensure() can seed a later session.
  let fontGlobal: number | null = null
  let fontOverrides: Record<string, number> = {}
  const effectiveFont = (id: string): number | null => fontOverrides[id] ?? fontGlobal
  let version = 0
  let tierChanges = 0

  /**
   * One subscription for the whole canvas. One per panel would make every
   * chunk cross N listeners and be discarded N-1 times — twenty times the work
   * to deliver the same bytes with twenty panels open.
   */
  bridge.pty.onData((chunk: PtyDataChunk) => {
    // Written straight through to xterm, never into React state: 16ms-batched
    // output through setState would re-render the canvas at 60Hz for content
    // React does not draw.
    const session = sessions.get(chunk.panelId)
    if (!session) return
    if (settling.has(chunk.panelId)) settle(session)
    const listening = outputs.has(chunk.panelId)
    const drawn = listening || inLines.has(chunk.panelId) ? () => {
      if (listening) outputs.notify(chunk.panelId)
      if (inLines.has(chunk.panelId) && sessions.get(chunk.panelId) === session && session.handle.takesBlocks()) free(session)
    } : undefined
    if (drawn === undefined) session.handle.write(chunk.data)
    else session.handle.write(chunk.data, drawn)
  })

  bridge.pty.onExit((info: PtyExitInfo) => {
    const session = sessions.get(info.panelId)
    if (!session) return
    session.status = { kind: 'exited', code: info.exitCode }
    session.handle.write(
      `\r\n\x1b[38;5;244m[process exited with code ${info.exitCode}]\x1b[0m\r\n`,
      () => outputs.notify(info.panelId)
    )
    // M1120. Nobody can have a program that is gone, and what waited for it is kept to be shown.
    session.unsent = 0
    if (session.held !== null) {
      session.held = null
      session.handle.setTypable(!session.lent)
      setGate(session)
    }
    if (forget(info.panelId)) setGate(session)
    bump()
    for (const listener of exitListeners) listener(info)
  })

  function bump(): void {
    version += 1
    for (const listener of listeners) listener()
  }

  const alive = (session: PanelSession | undefined): session is PanelSession =>
    session !== undefined && session.spawned && (session.status.kind === 'starting' || session.status.kind === 'running')

  /** Pastes go straight in unless a person has the terminal, or something is ahead of them. */
  function setGate(session: PanelSession): void {
    const shut = session.held !== null || enters.has(session.id) || outboxes.has(session.id)
    session.handle.gatePaste(shut ? (text) => { put(session, { text, send: false }) } : null)
  }
  function put(session: PanelSession, item: Outgoing): void {
    const box = outboxes.get(session.id) ?? []
    box.push(item)
    outboxes.set(session.id, box)
    drain(session)
    if (outboxes.has(session.id)) { setGate(session); bump() }
  }
  /** While what waits goes in: it is for this terminal, whoever else a broadcast would reach. */
  let onlyHere = false
  /** Its agent would read each line of this as its own. */
  const apart = (session: PanelSession, item: Outgoing): boolean =>
    item.send && session.spec.agent !== undefined && item.text.includes('\n') && !session.handle.takesBlocks()
  function drain(session: PanelSession, anyway = false): void {
    const box = outboxes.get(session.id)
    inLines.delete(session.id)
    // Not while it starts: main drops what is written before there is a process.
    while (box !== undefined && box.length > 0 && ready(session) && session.held === null && !enters.has(session.id)) {
      // Its Enter would answer the question, or send somebody's half-typed words.
      if (box[0]?.send && (asking(session.id) || session.unsent > 0)) break
      if (!anyway && box[0] !== undefined && apart(session, box[0])) { inLines.add(session.id); break }
      const pause = (keyed.get(session.id) ?? -Infinity) + (deps.afterKeyMs ?? AFTER_KEY_MS) - now()
      if (pause > 0) {
        clearTimeout(pauses.get(session.id))
        pauses.set(session.id, setTimeout(() => { if (sessions.get(session.id) === session) free(session, anyway) }, pause))
        break
      }
      const item = box.shift() as Outgoing
      onlyHere = true
      try { session.handle.pasteThrough(item.text, 'program') } finally { onlyHere = false }
      if (!item.send) continue
      const press = (): void => {
        clearTimeout(enters.get(session.id)?.timer)
        enters.delete(session.id)
        // A question opened in between, and this Enter would answer it. The words are the person's to send or copy.
        if (asking(session.id)) {
          undelivered.set(session.id, [...(undelivered.get(session.id) ?? []), item.text])
          setGate(session)
          bump()
          return
        }
        session.unsent = 0
        void bridge.pty.write({ panelId: session.id, data: '\r' })
        setGate(session)
      }
      enters.set(session.id, { text: item.text, press, timer: setTimeout(() => { press(); drain(session, anyway) }, ENTER_AFTER_MS) })
    }
    if (box?.length === 0) outboxes.delete(session.id)
    setGate(session)
  }
  function free(session: PanelSession, anyway = false): void {
    if (!outboxes.has(session.id)) return
    drain(session, anyway)
    bump()
  }
  onAgentTransition((id, state) => {
    const session = sessions.get(id)
    if (session === undefined) return
    if (state === 'wants-you') opened(id)
    free(session)
  })
  // A second question behind the first, with no moment between them.
  onAgentAsk((id) => { if (sessions.has(id) && getAgentState(id) === 'wants-you') opened(id) })
  function opened(id: PanelId): void {
    // Finished and waiting to be told something is not a question.
    const text = getAgentAsk(id)
    if (!/waiting for your input/i.test(text ?? '')) {
      const unsent = sessions.get(id)?.unsent ?? 0
      const last = questions.get(id)
      // Right behind another, that one key was its answer. Anything longer may be words somebody is writing.
      questions.set(id, { said: text !== undefined, line: last?.keyed === true && unsent === last.line + 1 ? last.line : unsent })
    }
  }
  /**
   * Open until a person answers it. Main calls it over at the first byte written, an arrow in its
   * menu or the terminal telling its program where the cursor is, and at a glance from the canvas. One
   * answered by a key this does not know stays open, and the message waits until somebody says to send it.
   */
  const asking = (id: PanelId): boolean => questions.has(id)
  /** Up and reading its line. */
  const ready = (session: PanelSession): boolean => session.status.kind === 'running' && !settling.has(session.id)
  /** It said something, or an unknown program is up: it is ready once nothing more comes for a moment. */
  function settle(session: PanelSession): void {
    const it = settling.get(session.id)
    if (it === undefined || session.status.kind !== 'running') return
    clearTimeout(it.timer)
    it.since ??= now()
    const left = Math.min(deps.settleMs ?? SETTLE_MS, it.since + SETTLE_MOST_MS - now())
    const done = (): void => {
      if (settling.get(session.id) !== it) return
      // Quiet is not ready: an agent slow to set up its line says so when it has. One that never does is waited for no longer than that.
      const more = it.since! + SETTLE_MOST_MS - now()
      if (session.spec.agent !== undefined && more > 0 && !session.handle.takesBlocks()) { it.timer = setTimeout(done, more); return }
      settling.delete(session.id)
      free(session)
    }
    if (left <= 0) done()
    else it.timer = setTimeout(done, left)
  }
  function typedInto(session: PanelSession, data: string): void {
    const before = session.unsent
    if (!onlyHere) keyed.set(session.id, now())
    const question = questions.get(session.id)
    // An arrow counts in a menu too: a notice in words is not always a question, and at a line it brings back old ones.
    session.unsent = unsentAfter(before, data)
    if (question === undefined) return
    // Escape may leave the words that were on the line, so those still count.
    // Return sends the answer, and not what was on the line before the question.
    if (data === '\r' && question.said) session.unsent = question.line
    if (data === '\r' || data === '\x1b' || data === '\x03') questions.delete(session.id)
    else if (before === question.line && /^[0-9yn]$/i.test(data)) {
      // A number picks an answer, unless it is the first letter of one in words.
      const typed = session.unsent
      question.keyed = true
      setTimeout(() => {
        if (sessions.get(session.id) !== session || session.unsent !== typed || questions.get(session.id) !== question) return
        questions.delete(session.id)
        session.unsent = question.line
        free(session)
      }, ANSWERED_AFTER_MS)
    }
  }
  function forget(id: PanelId): boolean {
    const enter = enters.get(id)
    if (enter) clearTimeout(enter.timer)
    enters.delete(id)
    questions.delete(id)
    clearTimeout(settling.get(id)?.timer)
    settling.delete(id)
    clearTimeout(pauses.get(id))
    pauses.delete(id)
    keyed.delete(id)
    inLines.delete(id)
    // One that is on the line without its Enter was not read either.
    const lost = [...(enter === undefined ? [] : [enter.text]), ...(outboxes.get(id) ?? []).map((o) => o.text)]
    outboxes.delete(id)
    if (lost.length > 0) undelivered.set(id, [...(undelivered.get(id) ?? []), ...lost])
    return lost.length > 0
  }

  function restoreScrollback(session: PanelSession): void {
    if (!session.rationed) return
    session.handle.configure({ scrollback: FULL_SCROLLBACK })
    session.rationed = false
  }

  function spawn(session: PanelSession): void {
    // Attach first: cols/rows must come from a fitted terminal so the shell's
    // first TIOCGWINSZ is correct. Spawning at 80x24 and resizing after makes
    // agent TUIs draw their frame twice.
    const { cols, rows } = session.handle.size()
    session.sentGrid = { cols, rows }
    session.spawned = true
    session.status = { kind: 'starting' }
    settling.set(session.id, {})
    bump()

    session.handle.onInput((data, pasted = false) => {
      // M1120. On screen only to be watched: a stray key or click goes nowhere. What the terminal
      // answers its program always goes, and so does what the app pasted.
      if (session.lent && session.held === null && !pasted && !isTerminalReply(data)) return
      const reply = isTerminalReply(data)
      // Typed right behind a message: its Enter goes first, or the two become one line.
      if (!pasted && !reply) {
        enters.get(session.id)?.press()
        if (session.held !== null) session.held.typed = true
      }
      const before = session.unsent
      // Broadcasting is armed only for a member of its target set. Clicking a
      // different terminal while the mode is visible must return that panel to
      // ordinary, one-recipient typing instead of silently adding a sender.
      // M1120. Nor may a terminal a person took over be a sender or a receiver of it.
      const targets = !onlyHere && session.held === null && inputTargets.has(session.id) ? inputTargets : new Set([session.id])
      for (const id of targets) {
        const target = sessions.get(id)
        // A broadcast is never a wake/restart mechanism. `spawned` alone is
        // not enough after an exit, and status is the registry's recorded
        // truth rather than a second renderer-side guess.
        if (!alive(target) || (target !== session && target.held !== null)) continue
        void bridge.pty.write({ panelId: id, data })
        if (!reply) typedInto(target, data)
        // The line was sent or cleared, so what waited for that goes in behind it.
        if (!reply && !pasted && target.unsent === 0 && target.held === null && !enters.has(id)) free(target)
      }
      // Said after the write: whoever hears it may hand this back, and what waits must not overtake this key.
      if (session.held !== null && (before === 0) !== (session.unsent === 0)) bump()
    })

    // THE FIFTH COPY SITE of the absent-stays-absent rule, built field by
    // field like the four before it (layout-schema, templateOf,
    // presetFromCapture, Canvas's onSpawn) — and the one that had never been
    // pinned. A field the spec carries that this call does not name never
    // reaches main, with no error and a chrome that keeps rendering the spec
    // as though it had: `agentOptions` was missing here from M23 until M37,
    // so a "plan mode" panel wore its chip and spawned in the CLI's default
    // mode. verify:registry worktree.1 and copy-site.1 read this request.
    bridge.pty
      .create({
        panelId: session.id,
        cwd: session.spec.cwd,
        command: session.spec.command,
        args: session.spec.args,
        agent: session.spec.agent,
        ...(session.spec.agentOptions === undefined ? {} : { agentOptions: session.spec.agentOptions }),
        ...(session.spec.worktree === undefined ? {} : { worktree: session.spec.worktree }),
        // M147/M149. The seventh copy site, and the one this comment's own
        // warning describes: `env` was carried by the spec from the sheet
        // through onSpawn and dropped HERE, so the process never saw it
        // (core env.spawn.1; verify:registry env.1 reads this request).
        ...(session.spec.env === undefined ? {} : { env: { ...session.spec.env } }),
        cols,
        rows
      })
      .then((result) => {
        session.status = {
          kind: 'running',
          pid: result.pid,
          command: result.command,
          cwd: result.cwd,
          reattached: result.reattached,
          // M37. Absent stays absent — a spread of `undefined` would read as
          // an outcome to the inspector's three-state row.
          ...(result.worktree === undefined ? {} : { worktree: result.worktree })
        }
        // Restarted meanwhile: what waits under this id is for the new one.
        if (sessions.get(session.id) === session) {
          // One that was running all along has its line up. An agent says something first; anything else may not.
          if (result.reattached) { settling.delete(session.id); free(session) } else if (session.spec.agent === undefined) settle(session)
        }
        const pasted = early.get(session)
        early.delete(session)
        if (sessions.get(session.id) === session) for (const text of pasted ?? []) session.handle.pasteThrough(text, 'hand')
        bump()
      })
      .catch((error: unknown) => {
        session.status = { kind: 'error', message: String(error) }
        forget(session.id)
        bump()
      })
  }

  /**
   * Tier changes only flip a flag and notify. Attachment cannot happen here:
   * attach() calls term.open(), which measures a laid-out node, and the host
   * is not in the document until React has rendered a slot for it — which it
   * only does once the tier says 'live'. So the view calls attachSlot() back
   * once the host is actually mounted.
   */
  function setTier(session: PanelSession, tier: Tier): void {
    // M508. Crossing live in either direction is being looked at. On the way
    // IN, a rationed session gets its full buffer back before it is shown,
    // so new output from here on is kept at the full depth again.
    if (tier === 'live' || session.tier === 'live') session.seenAt = now()
    if (tier === 'live') restoreScrollback(session)
    session.tier = tier
    tierChanges += 1
    bump()
  }

  return {
    ensure(id, spec, options) {
      const existing = sessions.get(id)
      if (existing) return existing
      const handle = factory.create(id)
      // A session born after applyTerminalOptions inherits the current options.
      if (Object.keys(terminalOptions).length > 0) handle.configure(terminalOptions)
      // M49. And its effective font size, so its first fit is the right one.
      const seededFont = effectiveFont(id)
      if (seededFont !== null) handle.configure({ fontSize: seededFont })
      const session: PanelSession = {
        id,
        spec,
        handle,
        status: { kind: 'idle' },
        tier: 'card',
        spawned: false,
        sentGrid: null,
        lastFocusedAt: 0,
        dormant: options?.dormant ?? false,
        seenAt: now(),
        rationed: false,
        lent: false,
        lentSeq: 0,
        held: null,
        refused: 0,
        unsent: 0
      }
      sessions.set(id, session)
      // Deliberately no bump(): ensure() is called while Canvas renders, and
      // notifying a useSyncExternalStore subscriber mid-render makes React
      // warn about updating a component while rendering another. The panel
      // list living in React state is already what triggers that render.
      return session
    },

    get: (id) => sessions.get(id),
    // Allocates a fresh array every call — fine for one-off reads, but never
    // pass this directly as a useSyncExternalStore getSnapshot: a new
    // reference every render looks like a change on every render and loops
    // forever. version() is the stable scalar for that; snapshot the array
    // only when version() has actually advanced.
    all: () => [...sessions.values()],

    applyTiers(tiers) {
      for (const session of sessions.values()) {
        const next = tiers[session.id] ?? 'card'
        if (next !== session.tier) setTier(session, next)
      }
    },

    attachSlot(id) {
      const session = sessions.get(id)
      // M1120. Lent: the host is on another screen, and fitting it to this one would signal the process.
      if (!session || session.lent) return
      // The host is in the document now, so open() can measure it.
      session.handle.attach()
      if (!session.spawned) {
        // A dormant panel gets its terminal but not its process. Under the
        // tiering rule it should never be live at all; this second guard means
        // "no process starts by itself" does not rest on lod.ts alone.
        if (session.dormant) return
        spawn(session)
        return
      }
      // Already running: the grid MAY have changed while it was carded — but
      // usually it has not, and an unconditional resize sends a SIGWINCH that
      // makes a full-screen agent TUI repaint for nothing. The spec's
      // tier-transition table says "pty.resize only if cols/rows changed", so
      // compare against what was last sent.
      const { cols, rows } = session.handle.size()
      const sent = session.sentGrid
      if (sent && sent.cols === cols && sent.rows === rows) return
      session.sentGrid = { cols, rows }
      void bridge.pty.resize({ panelId: session.id, cols, rows })
    },

    detachSlot(id) {
      const session = sessions.get(id)
      if (!session || session.lent) return
      // Frees the WebGL context. Never kills: the PTY keeps running and its
      // output keeps arriving, which is the entire reason this registry exists.
      session.handle.detach()
    },

    refit(id) {
      const session = sessions.get(id)
      // A carded panel has no attached host to measure; its grid is settled on
      // the next attachSlot, which already compares against sentGrid.
      if (!session || session.tier !== 'live' || session.lent) return
      session.handle.refit()
      if (!session.spawned) return
      // A process that has already exited has nothing to signal. attachSlot
      // deliberately does NOT carry this guard: its behaviour is M3-proven and
      // a pty:resize for a dead session is a main-side no-op, so the asymmetry
      // is harmless — noted here so it does not read as an oversight.
      if (session.status.kind === 'exited') return
      // At most one pty:resize, and none at all when the new box happens to
      // fit the same grid — the same SIGWINCH economy attachSlot practises.
      const { cols, rows } = session.handle.size()
      const sent = session.sentGrid
      if (sent && sent.cols === cols && sent.rows === rows) return
      session.sentGrid = { cols, rows }
      void bridge.pty.resize({ panelId: id, cols, rows })
    },

    focus(id) {
      const session = sessions.get(id)
      if (!session) return
      session.lastFocusedAt = now()
      if (session.tier === 'live' && !session.lent) session.handle.focus()
      bump()
    },
    setInputTargets(ids) {
      inputTargets = new Set(ids)
    },

    // Same caveat as all(): a fresh object every call, so it is not a safe
    // useSyncExternalStore getSnapshot on its own — gate a re-read on
    // version() having changed, the same as the panel list.
    lastFocusedAt() {
      const stamps: Record<PanelId, number> = {}
      for (const session of sessions.values()) stamps[session.id] = session.lastFocusedAt
      return stamps
    },

    wake(id) {
      const session = sessions.get(id)
      if (!session || !session.dormant) return
      session.dormant = false
      // Only spawn if the host is actually attached: spawn() reads
      // handle.size(), which needs a fitted terminal. If the panel is still
      // carded, clearing the flag is enough — tiering will promote it and
      // attachSlot will spawn on the way in.
      if (session.tier === 'live' && !session.spawned) spawn(session)
      else bump()
    },

    start(id, box) {
      const session = sessions.get(id)
      // A live tier's own slot starts it, at the size it really has.
      if (!session || session.spawned || session.dormant || session.tier === 'live') return
      session.handle.measureIn(box)
      spawn(session)
    },

    lend(id, slot) {
      const session = sessions.get(id)
      if (!session || !session.spawned) return null
      session.lent = true
      session.lentSeq += 1
      const mine = session.lentSeq
      session.seenAt = now()
      restoreScrollback(session)
      session.handle.setTypable(session.held !== null)
      session.handle.present(slot)
      bump()
      return () => {
        if (sessions.get(id) !== session || !session.lent || session.lentSeq !== mine) return
        session.handle.withdraw()
        session.handle.setTypable(true)
        session.lent = false
        session.seenAt = now()
        bump()
      }
    },

    resize(id, slot) {
      const session = sessions.get(id)
      if (session?.lent && slot.contains(session.handle.host)) session.handle.present(slot)
    },

    hold(id) {
      const session = sessions.get(id)
      if (session?.status.kind !== 'running') return false
      if (session.held !== null) return true
      // A message on the line without its Enter gets it on time, or before the first key: see onInput.
      session.held = { since: now() }
      setGate(session)
      session.handle.setTypable(true)
      bump()
      return true
    },

    release(id, { anyway = false } = {}) {
      const session = sessions.get(id)
      if (!session || session.held === null) return { kind: 'not-held' }
      const box = outboxes.get(id) ?? []
      if (!anyway && session.unsent > 0 && box.length > 0) return { kind: 'unsent', waiting: box.length }
      session.held = null
      if (anyway) session.unsent = 0
      session.handle.setTypable(!session.lent)
      // What goes in now, or behind an Enter that is on its way. The rest waits for you to answer, or to send the line.
      let delivered = 0
      for (const [i, item] of box.entries()) {
        if (item.send && (asking(id) || session.unsent > 0 || box[i - 1]?.send === false || apart(session, item))) break
        delivered += 1
      }
      drain(session)
      bump()
      return { kind: 'released', delivered }
    },

    waiting: (id) => outboxes.get(id)?.length ?? 0,

    tell(id, text) {
      const session = sessions.get(id)
      if (!alive(session)) return 'not-running'
      // A message whose Enter is still to come is on the line too, and the next one waits for it.
      if (session.held === null && session.unsent > 0 && !enters.has(id) && !asking(id)) return 'half-typed'
      const waits = session.held !== null || !ready(session) || asking(id)
      put(session, { text, send: true })
      return waits || inLines.has(id) ? 'waiting' : 'sent'
    },

    asking,
    inLines: (id) => inLines.has(id),
    ready: (id) => { const session = sessions.get(id); return session !== undefined && ready(session) },
    sendNow(id) {
      const session = sessions.get(id)
      if (session === undefined || session.held !== null || !ready(session)) return
      questions.delete(id)
      session.unsent = 0
      free(session, true)
    },

    undelivered: (id) => undelivered.get(id) ?? NONE,
    forgetUndelivered(id) { if (undelivered.delete(id)) bump() },

    pasteByHand(id, text) {
      const session = sessions.get(id)
      if (!session) return false
      // Only watched: whoever is watching is told why nothing happened.
      if (session.lent && session.held === null) { session.refused += 1; bump(); return false }
      if (session.held !== null) session.held.typed = true
      // Not started yet: main would drop it, and it would still count as words on a line that is empty.
      if (session.status.kind === 'starting') { early.set(session, [...(early.get(session) ?? []), text]); return true }
      session.handle.pasteThrough(text, 'hand')
      return true
    },

    onOutput: (id, listener) => outputs.subscribe(id, listener),

    applyTerminalOptions(options) {
      Object.assign(terminalOptions, options)
      for (const session of sessions.values()) session.handle.configure(options)
    },

    setFontSizes({ global, overrides }) {
      fontGlobal = global
      fontOverrides = { ...overrides }
      for (const session of sessions.values()) {
        const size = effectiveFont(session.id)
        if (size === null) continue
        const current = session.handle.options().fontSize
        if (current === size) continue
        session.handle.configure({ fontSize: size })
        // One refit per live session per commit; a detached one has no host
        // to measure and settles on its next attach. refit() itself sends
        // at most one pty:resize, and none when the grid did not change.
        if (session.tier === 'live') this.refit(session.id)
      }
    },

    version: () => version,
    statusVersion: () => version - tierChanges,

    bumpVersion: () => bump(),

    touch(id) {
      const session = sessions.get(id)
      if (!session) return
      // Deliberately no handle.focus() — see the interface comment. This is
      // focus()'s first two lines and none of its third.
      session.lastFocusedAt = now()
      bump()
    },

    rationMemory() {
      const at = now()
      const trim = rationPlan([...sessions.values()].map((s) => ({
        // M1120. Lent is on screen too, whatever its panel's tier says.
        id: s.id, tier: s.lent ? 'live' : s.tier, seenAt: Math.max(s.seenAt, s.lastFocusedAt), rationed: s.rationed
      })), at)
      for (const id of trim) {
        const session = sessions.get(id)
        if (!session) continue
        session.handle.configure({ scrollback: RATIONED_SCROLLBACK })
        session.rationed = true
      }
      return trim
    },

    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    onExit(listener) {
      exitListeners.add(listener)
      return () => exitListeners.delete(listener)
    },

    async dispose(id) {
      const session = sessions.get(id)
      // Local cleanup only when there is a local session to clean up.
      if (session) {
        forget(id)
        session.handle.dispose()
        sessions.delete(id)
      }
      // The kill, by contrast, is sent UNCONDITIONALLY — even when `session`
      // is undefined — and that is deliberate, not a fallthrough. Two
      // reasons stack here, one from M4c and one from M7.
      //
      // M4c: unconditional since then, and the `spawned` guard that used to
      // stand here was a real leak rather than an optimisation. Under
      // node-pty a never-spawned panel genuinely had no process. Under tmux
      // it may own a SURVIVING session — reattachable after a reload but
      // never promoted to live, because it was off-screen or held back by
      // LIVE_BUDGET — and skipping the kill leaves that agent running with
      // no panel able to reach it for the rest of the run.
      //
      // M7: `session` can be undefined for the very same class of reason,
      // one hop further out. A workspace switch never disposes a HIDDEN
      // workspace's sessions on the way out ("demote, not dispose" — see
      // switchWorkspace's own doc comment in Canvas.tsx), so a panel spawned
      // in a workspace this renderer no longer holds a PanelSession for —
      // because it was switched away from and then this renderer reloaded
      // (Cmd+R restores only the ACTIVE workspace's panels), or was never
      // rendered here at all in this run — can still own a surviving tmux
      // session with nothing local to represent it. Returning early here
      // without sending pty.kill would leave that session running forever
      // the moment its WORKSPACE RECORD is deleted: no UI can ever reach it
      // again, and it burns tokens until quit kill-servers the whole socket.
      //
      // Both cases mirror main's OWN PtyManager.kill, which deliberately
      // reaches backend.destroy(panelId) even for an id it holds no local
      // session for either (verify:pty-manager 14c) — this is the
      // renderer-side half of that same rule, not two separate ones. The
      // cost when there really is nothing on either side is one wasted IPC
      // round trip. Still exactly ONE call to pty.kill here, and dispose()
      // is still exactly ONE of the two `pty.kill` call sites in this file
      // (disposeAll is the other); nothing here adds a third caller
      // anywhere else, in particular not in Canvas.tsx.
      //
      // The promise is returned, not discarded, so restart can await it. bump()
      // still runs BEFORE the await: the local teardown above is already
      // done, and subscribers need to hear about it on the same tick they
      // always have — moving the bump behind the await would delay every
      // close by one IPC round trip and make verify:panels' close checks
      // flaky for a reason nothing points at.
      const killed = bridge.pty.kill(id)
      if (session) bump()
      await killed
    },

    disposeAll() {
      // One of two places a PTY is killed; dispose(id) is the other. Tiering
      // is neither, and must never become either. Unguarded on `spawned` for
      // the same reason dispose() is — see there.
      // No production caller since M4c: a renderer teardown must DETACH tmux
      // clients, not kill sessions. See the interface declaration above.
      for (const session of sessions.values()) {
        forget(session.id)
        session.handle.dispose()
        void bridge.pty.kill(session.id)
      }
      sessions.clear()
      bump()
    }
  }
}
