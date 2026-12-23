import { useState, useEffect, useRef, useCallback, type Dispatch, type SetStateAction } from 'react'
import type { SessionBackendInfo } from '@shared/ipc-contract'
import { type Panel, isTerminalPanel, isFilePanel } from '@renderer/panels/panels'
import type { History } from '@renderer/panels/history'
import { clearFileResult } from '@renderer/session/file-store'
import { clearToolbox } from '@renderer/session/toolbox-store'
import { disposeChat } from '@renderer/chat/useChatSessions'
import { disposeWatcher } from '@renderer/watcher/useWatchers'
import { clearBrowser } from '@renderer/browser/browser-store'
import { clearAgentState } from '@renderer/session/agent-state-store'
import { forgetEdgesFor } from './useEdgeActivity'
import { forgetAgentLinksFor } from './agent-links-store'
import { clearLastLine } from '@renderer/session/last-line-store'
import { clearLastActive } from '@renderer/session/last-active-store'
import { clearLiveSession } from '@renderer/session/live-session-store'
import { clearSubagents } from '@renderer/session/subagent-store'
import { clearTrail } from '@renderer/skills/skill-trail-store'
import { clearUsage } from '@renderer/session/usage-store'
import { clearMachineCost } from '@renderer/session/machine-cost-store'
import { clearScrollbackTail } from '@renderer/session/scrollback-store'
import { pruneGroups } from '@renderer/groups/groups'
import { retainSelection } from './canvas-constants'
import type { CanvasState } from '@shared/layout-schema/types'
import type { PersistedGroup } from '@shared/groups'
import type { createRegistry } from '@renderer/session/session-registry'

/**
 * Which panels came back asleep, and what an undo or a redo does to the
 * sessions of the panels it adds or removes.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseDormancyDeps {
  initial: CanvasState
  liveSessionIds: Set<string>
  setDemotingPanelIds: Dispatch<SetStateAction<ReadonlySet<string>>>
  setFocusedId: Dispatch<SetStateAction<string | null>>
  setGroups: Dispatch<SetStateAction<PersistedGroup[]>>
  setPanels: Dispatch<SetStateAction<Panel[]>>
  setSelectedIds: Dispatch<SetStateAction<ReadonlySet<string>>>
  setWakingPanelIds: Dispatch<SetStateAction<ReadonlySet<string>>>
  registry: ReturnType<typeof createRegistry>
}

export function useDormancy(deps: UseDormancyDeps) {
  const {
    initial, liveSessionIds, setDemotingPanelIds, setFocusedId, setGroups, setPanels, setSelectedIds, setWakingPanelIds, registry
  } = deps
  // One shot: the backend cannot change during a run, so this is not a
  // subscription. A failure leaves it null and the HUD simply says nothing,
  // which is the correct silent case — we only ever speak up for bad news.
  const [backendInfo, setBackendInfo] = useState<SessionBackendInfo | null>(null)
  useEffect(() => {
    let cancelled = false
    void window.canvas.session
      .info()
      .then((info) => {
        if (!cancelled) setBackendInfo(info)
      })
      .catch((error: unknown) => {
        console.warn('[backend] could not read the session backend', error)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Panels that came from disk start dormant; first-run panels do not. The
  // renderer is what generates first-run panels, so it is also what knows
  // which panels were restored — no flag has to cross the IPC boundary.
  //
  // A restored panel with a live tmux session is subtracted out here: it has
  // no process to spawn, so M4b's dormancy rule does not apply to it — see
  // renderer/main.tsx for the full rule this settles.
  const [dormantIds, setDormantIds] = useState<ReadonlySet<string>>(
    () => new Set(initial.panels.map((p) => p.id).filter((id) => !liveSessionIds.has(id)))
  )
  // M81. `tc status` answers from an effect installed once, so every fact it
  // reads must come from a ref: a captured `dormantIds` told the supervisor a
  // woken panel was still asleep while the pill beside it said `idle`.
  const dormantIdsRef = useRef(dormantIds)
  dormantIdsRef.current = dormantIds
  const prevDormantRef = useRef<ReadonlySet<string>>(dormantIds)
  // Paint-only demote/wake: a single id flipping dormant gets a CSS beat.
  // A workspace switch replaces the whole set and must not choreograph every
  // card — that would be layout-adjacent motion on panels whose xterm is
  // already unmounted.
  useEffect(() => {
    const prev = prevDormantRef.current
    const demoted: string[] = []
    for (const id of dormantIds) if (!prev.has(id)) demoted.push(id)
    const woken: string[] = []
    for (const id of prev) if (!dormantIds.has(id)) woken.push(id)
    prevDormantRef.current = dormantIds
    if (demoted.length === 1) setDemotingPanelIds((current) => new Set(current).add(demoted[0]!))
    if (woken.length === 1) setWakingPanelIds((current) => new Set(current).add(woken[0]!))
  }, [dormantIds])

  // Applying a history state has to reach the registry too: an undone close
  // must recreate the panel's session, and it comes back DORMANT because its
  // PTY was killed on the click that closed it and there is nothing to
  // revive — registry.ensure (in the useMemo below) recreates the session
  // from scratch once the panel reappears in `panels`, and passing dormant:
  // true for it is what turns that into a card instead of a fresh spawn.
  //
  // Takes the PREVIOUS present array as its first argument, not just `next`.
  // Before M7 the departing set was derived from the WHOLE registry (every
  // session not in `next.present`), which was self-healing rather than a
  // shortcut: the registry only ever held ids from this one canvas's own
  // history, so "everything the registry has that `next` doesn't" and
  // "everything THIS transition just dropped" were the same set. M7 breaks
  // that equivalence — the registry now legitimately holds sessions for every
  // OTHER workspace too (see switchWorkspace's "demote, not dispose" doc
  // comment) — so a registry-wide diff would dispose every hidden workspace's
  // sessions on ANY undo/redo in this one, including a genuine no-op (empty
  // past/future, `next === previous`, nothing actually moved). Diffing
  // against the specific state this transition left, instead, gives the
  // right answer in both worlds: a real undo/redo still disposes exactly the
  // panel(s) that vanished from `present`, and a no-op disposes nothing,
  // because previousIds and ids are then identical.
  const applyHistory = useCallback((previousPresent: Panel[], next: History<Panel[]>) => {
    const ids = new Set(next.present.map((p) => p.rect.id))
    // Undo of a spawn (or redo of a close) removes a panel from `present`
    // without ever routing through onClosePanel, so without this loop a
    // panel undone out of existence keeps a live PTY forever: no panel
    // remains to render a close button for it, and the NEXT action clears
    // `future`, so redo cannot bring it back either. Calling registry.dispose
    // here is legitimate, not a violation of "tiering must never reach
    // dispose" — undo of a spawn IS an explicit panel removal, the same act
    // the close button and the reset handler perform, just driven by Cmd+Z
    // instead of a click. It does not add a caller of pty.kill: dispose(id)
    // and disposeAll() remain the only two (see session-registry.ts), and
    // routing through dispose() rather than calling pty.kill directly is
    // exactly what keeps that count true.
    // GUARDED FOR REVIEW NODES, the same branch onClosePanel takes one
    // screenful of reasons further down. A node owns no PanelSession, and
    // the registry's dispose sends pty.kill even for an id this renderer
    // holds no local session for (see CLAUDE.md, "dispose(id) sends pty.kill
    // even when this renderer holds no local session for that id") — so an
    // unguarded node undone out of existence sends a tmux kill-session named
    // after a panel that never had one, and drops in main the baseline of
    // whatever panel later recycles that id. M16's file panel is the SECOND
    // sessionless kind, and its arrival is what turns the old positive test
    // (`isReviewPanel`) from safe into wrong: a file panel satisfies
    // !isReviewPanel, so it would have taken the dispose branch and sent
    // exactly the stray kill this guard exists to prevent. The test is now
    // `!isTerminalPanel`, which is still a POSITIVE question about the one
    // kind that owns a process — see isTerminalPanel's own comment for why it
    // is spelled as it is. The guard stays on the ITERATION rather than on the
    // call, which is what keeps verify:panels 94's dispose-call-site count at
    // five.
    for (const panel of previousPresent) {
      if (!isTerminalPanel(panel)) {
        // A file panel's own cache still has to go — for the reason the two
        // clears below exist: without it the map grows for the life of the
        // renderer and a recycled id inherits a dead panel's file. Gated on
        // the panel actually being GONE, exactly as the dispose branch is: an
        // undo that merely moved a panel leaves it mounted, and clearing a
        // mounted panel's result puts it back to "reading…" with nothing left
        // to re-read it, because the effect's deps did not change.
        // The file is KEPT here (drop: false): an undo that removes a chat
        // panel can be redone, and the redone panel carries the same session
        // id — its transcript must still be there to render. Only an
        // explicit close, a reset and a workspace delete drop the file.
        if (!ids.has(panel.rect.id)) { clearFileResult(panel.rect.id); clearToolbox(panel.rect.id); disposeChat(panel.rect.id, false); disposeWatcher(panel.rect.id); clearBrowser(panel.rect.id) }
        continue
      }
      if (!ids.has(panel.rect.id)) {
        registry.dispose(panel.rect.id)
        // Without this the agent-state map grows for the life of the
        // renderer and a recycled id inherits a dead panel's border.
        clearAgentState(panel.rect.id)
        // M231. Beside every other per-panel store cleared here: without it the
        // edge maps grow for the life of the renderer and a recycled panel id
        // inherits a dead edge's fire.
        forgetEdgesFor(panel.rect.id); forgetAgentLinksFor(panel.rect.id)
        clearLastLine(panel.rect.id)
        clearLastActive(panel.rect.id)
        clearLiveSession(panel.rect.id)
        clearSubagents(panel.rect.id)
        clearTrail(panel.rect.id)
        clearUsage(panel.rect.id)
        clearMachineCost(panel.rect.id)
        clearScrollbackTail(panel.rect.id)
      }
    }
    // File acceptance and handoff links are facts, not canvas geometry history.
    setPanels((current) => next.present.map((panel) => {
      const live = current.find((p) => p.rect.id === panel.rect.id)
      return isFilePanel(panel) && live && isFilePanel(live) && live.source.checklist !== undefined
        ? { ...panel, source: live.source } : panel
    }))
    setGroups((current) => pruneGroups(current, ids))
    setDormantIds((current) => {
      const merged = new Set([...current].filter((id) => ids.has(id)))
      for (const panel of next.present) {
        const session = registry.get(panel.rect.id)
        // Read the registry's OWN dormant flag, not `!spawned`. registry.wake
        // clears session.dormant but does not spawn (a woken panel still has
        // to be promoted to live before attachSlot spawns it) — so a panel
        // woken while zoomed out below LIVE_MIN_SCALE stays unspawned with
        // dormant already false. Re-deriving from `!spawned` would put it
        // back in dormantIds on the next undo even though registry.ensure
        // (in the tiering memo) returns that SAME session untouched, leaving
        // its card reading "not started" instead of "click to start" until
        // another click. Keying off session.dormant means the two can never
        // diverge for a panel whose session already exists.
        //
        // A session of `undefined` is the OTHER case this loop has to cover:
        // undoing a close deletes the session entirely (registry.dispose),
        // so it does not exist yet here and the memo below recreates it from
        // scratch once `panels` re-renders. That recreation is what must
        // come back dormant (its PTY is gone with nothing to revive), so a
        // missing session counts as dormant too.
        if (!session || session.dormant) merged.add(panel.rect.id)
      }
      return merged
    })
    setSelectedIds((current) => retainSelection(current, (id) => ids.has(id)))
    setFocusedId((id) => (id && ids.has(id) ? id : null))
  }, [])

  return { backendInfo, dormantIds, setDormantIds, dormantIdsRef, applyHistory }
}
