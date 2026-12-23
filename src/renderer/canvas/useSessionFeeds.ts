import { useEffect, useRef, useCallback, useState, type RefObject } from 'react'
import { applyAgentState, onAgentTransition, attentionIds } from '@renderer/session/agent-state-store'
import { applyTrail } from '@renderer/skills/skill-trail-store'
import { approvals, getChat, scrollToTurn } from '@renderer/chat/chat-store'
import { isChatPanel, type Panel, type TerminalPanel } from '@renderer/panels/panels'
import { applyLiveSession } from '@renderer/session/live-session-store'
import { applySubagents } from '@renderer/session/subagent-store'
import { applyFileResult } from '@renderer/session/file-store'
import { useVault } from './useVault'
import { applyUsage } from '@renderer/session/usage-store'
import type { ShellChrome } from '@renderer/shell/useShellChrome'
import type { JumpDirection } from './attention'
import type { PaletteActions } from '@renderer/palette/commands'

// How long an attention landing stays lit. Matches `.landing-halo`'s
// animation in styles.css: the timer only unmounts what the CSS has already
// faded, and under reduced motion (animation forced off) it is the whole
// signal — a still ring shown for this long, then gone.
const LANDING_LIT_MS = 900

/**
 * Everything a running session reports that the canvas keeps: its state, its
 * trail, its subagents, its files and its usage, and the jump to one that waits.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseSessionFeedsDeps {
  chromeRef: RefObject<ShellChrome>
  displayPanelsRef: RefObject<Panel[]>
  jumpAttentionImplRef: RefObject<(direction: JumpDirection) => void>
  landing: { seq: number; landed: boolean; }
  landingTargetRef: RefObject<string | null>
  openRequestOfRef: RefObject<(panelId: string) => void>
  paletteActionsRef: RefObject<PaletteActions | null>
  terminalPanels: TerminalPanel[]
}

export function useSessionFeeds(deps: UseSessionFeedsDeps) {
  const {
    chromeRef, displayPanelsRef, jumpAttentionImplRef, landing, landingTargetRef, openRequestOfRef, paletteActionsRef, terminalPanels
  } = deps
  // ONE subscription for the whole canvas, not one per panel: the payload
  // names its own panel, and the store fans it out to exactly the panel that
  // subscribed to that id. A per-panel subscription would mean every panel
  // receiving and discarding every other panel's updates — the same argument
  // the single Cmd+C/Cmd+V subscription above makes.
  useEffect(() => window.canvas.agent.onState((update) => {
    // M704. The ask and since ride along for the Command page; the store keeps them beside the state.
    applyAgentState(update.panelId, update.state, update.owner, { ask: update.ask, since: update.since })
  }), [])

  /**
   * M130. THE TRAIL, refreshed on the two moments it can have changed — and
   * on no timer of its own.
   *
   * A terminal's trail is a tail of the CLI's transcript in MAIN, so asking
   * costs an invoke and a read; a hot poll would spend one per panel per tick
   * for a canvas nobody is looking at, which is the same arithmetic
   * `machine:sample` is scheduled by the renderer to avoid. The two moments
   * are: once when this renderer first sees the panel (a relaunch must show
   * what the last session did), and every time its agent goes IDLE — the
   * transition that means a turn just ended, the same one M41's handoff and
   * M105's last line already ride, taken from `onAgentTransition` so this
   * adds no second `agent.onState`.
   *
   * A CHAT is deliberately absent from both: its trail is derived from turns
   * already in this renderer's memory (`trailFromTurns`) and there is nothing
   * to ask anyone for.
   */
  const trailAskedRef = useRef<Set<string>>(new Set())
  useEffect(() => onAgentTransition((panelId, state) => {
    if (state !== 'idle') return
    void window.canvas.skill.trail(panelId).then((trail) => applyTrail(panelId, trail)).catch(() => {})
  }), [])
  useEffect(() => {
    for (const panel of terminalPanels) {
      if (trailAskedRef.current.has(panel.rect.id)) continue
      trailAskedRef.current.add(panel.rect.id)
      const id = panel.rect.id
      void window.canvas.skill.trail(id).then((trail) => applyTrail(id, trail)).catch(() => {})
    }
  }, [terminalPanels])

  // M43. A clicked OS notification frames its panel — the Cmd+J path, which
  // never wakes. Read through the ref so this subscribes once and never goes
  // stale as paletteActions is rebuilt.
  // M249. Named so the command pill's Jump runs the SAME landing a clicked
  // notification does (goToPanel: frame, raise, select — never wake), rather
  // than a third copy of "go to a waiting panel". Stable identity: it reads
  // the actions through their ref.
  const jumpToAttention = useCallback((panelId: string) => {
    landingTargetRef.current = panelId
    paletteActionsRef.current?.goToPanel(panelId)
    openRequestOfRef.current(panelId)
  }, [])
  // Decision queue. EVERY "needs you" door lands on the REQUEST, never only
  // on the agent: a chat's pending permission opens in the queue beside it
  // (the one surface that resolves it, #16), a chat's question is scrolled
  // into view in its conversation, and a terminal's prompt is the terminal
  // itself. Nothing here focuses or acknowledges — focus is the renderer's
  // single acknowledgement trigger, and a jump that cleared the badge on
  // arrival would take the decision away before the person read it.
  // Decision queue. A row that names a WAITING panel — the rail, the Dock's
  // "jump", Orchestrate's jump — lands on its request like every attention
  // door; any other panel is just framed, as goToPanel always did.
  const goToPanelOrRequest = useCallback((panelId: string) => {
    const waiting = attentionIds().includes(panelId) || approvals().some((a) => a.id === panelId)
    if (waiting) jumpToAttention(panelId)
    else paletteActionsRef.current?.goToPanel(panelId)
  }, [jumpToAttention])
  openRequestOfRef.current = (panelId: string) => {
    const request = approvals().find((a) => a.id === panelId)
    if (request !== undefined) { chromeRef.current.openAttentionAt(request.requestId); return }
    const panel = displayPanelsRef.current.find((p) => p.rect.id === panelId)
    if (panel === undefined || !isChatPanel(panel)) return
    const turns = getChat(panelId).turns.length
    if (turns > 0) scrollToTurn(panelId, turns - 1)
  }

  // Attention navigation's arrival: after the camera lands, the destination
  // frame is briefly lit, or a person flown across a busy canvas has to
  // hunt for which of the panels now on screen is the one that wanted them.
  // Keyed on the settle, never on `flying` turning false — a reduced-motion
  // or already-framed jump never flies at all, and is still an arrival.
  // A settle that did not land (a gesture grabbed the camera) disarms: the
  // person has already chosen to look somewhere else.
  const [landingLit, setLandingLit] = useState<{ id: string; seq: number } | null>(null)
  useEffect(() => {
    const id = landingTargetRef.current
    if (landing.seq === 0 || id === null) return
    landingTargetRef.current = null
    if (landing.landed) setLandingLit({ id, seq: landing.seq })
  }, [landing])
  useEffect(() => {
    if (landingLit === null) return
    const timer = setTimeout(() => setLandingLit(null), LANDING_LIT_MS)
    return () => clearTimeout(timer)
  }, [landingLit])
  // D17 / 4.4. A notification click can name a panel in a HIDDEN workspace —
  // main keeps those sessions running and notifies for them. Read through a
  // ref assigned below, once workspaceRows and switchWorkspace exist, so a
  // click there switches first instead of framing an id this canvas lacks.
  const attentionJumpRef = useRef<(panelId: string) => void>(jumpToAttention)
  // The UX pass: the menu-bar item's "show the next" sends no id — it is ⌘J.
  useEffect(() => window.canvas.agent.onAttentionJump((id) => {
    if (typeof id === 'string') attentionJumpRef.current(id)
    else jumpAttentionImplRef.current(1)
  }), [])

  // One subscription for the whole canvas, like agent.onState above and for the
  // same reason: the store fans out per panel id, so a per-panel subscription
  // here would deliver every panel's update to every panel.
  useEffect(() => window.canvas.session.onLive((update) => {
    applyLiveSession(update.panelId, update.cwd, update.currentCommand)
  }), [])

  // One subscription for the whole canvas, like session.onLive above and for
  // the same reason: the store fans out per panel id, so a per-panel
  // subscription here would deliver every panel's update to every panel.
  useEffect(() => window.canvas.session.onSubagents((update) => {
    applySubagents(update.panelId, update)
  }), [])

  // The fourth canvas-wide subscription, for the same reason as the ones
  // above: main's file:changed names its own panel and the store fans it out
  // to exactly the panel that subscribed to that id, so a per-panel
  // subscription would deliver every file's change to every file panel. It
  // carries the whole RESULT rather than a "something changed" ping, so a
  // panel that is mounted but scrolled away is updated without a second
  // round trip.
  useEffect(() => window.canvas.file.onChanged((event) => {
    applyFileResult(event.panelId, event.result)
  }), [])

  /**
   * M85. THE VAULT: its folder from the settings, its notes from main, and a
   * bump whenever anything under a watched file changes so an agent writing
   * a note into the folder appears without a gesture.
   *
   * The signal is a COUNTER rather than the event: the vault does not care
   * WHICH file changed (its own read is a walk), and passing the event would
   * re-read on every keystroke of an editor's save while a counter coalesces
   * into one render.
   */
  const [vaultRoot, setVaultRoot] = useState('')
  // False until the settings have answered once — see FileNode's `vaultReady`.
  const [vaultReady, setVaultReady] = useState(false)
  useEffect(() => {
    let live = true
    const read = (): void => {
      void window.canvas.settings.list().then((rows) => {
        if (!live) return
        const row = rows.find((r) => r.id === 'vault.root')
        if (row) setVaultRoot(typeof row.value === 'string' ? row.value : '')
        setVaultReady(true)
      }).catch(() => setVaultReady(true))
    }
    read()
    const off = window.canvas.settings.onChanged(read)
    return () => { live = false; off() }
  }, [])
  const vault = useVault(vaultRoot)

  // Read at CALL time by the note's verbs, which are memoised above where
  // `vaultRoot` is declared — the same forward-ref shape `noteRootRef` uses.
  const vaultRootRef = useRef('')
  vaultRootRef.current = vault.root

  // The fifth canvas-wide subscription, for the same reason as the ones
  // above: the store fans out per panel id, so a per-panel subscription here
  // would deliver every panel's usage update to every panel.
  useEffect(() => window.canvas.session.onUsage(({ panelId, usage }) => {
    applyUsage(panelId, usage)
  }), [])

  return { jumpToAttention, goToPanelOrRequest, landingLit, attentionJumpRef, vaultReady, vault, vaultRootRef }
}
